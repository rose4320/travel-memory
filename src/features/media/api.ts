import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseClient } from "@/lib/firebase/client";
import { mediaInputSchema, type MediaKind, type TripMedia } from "@/features/trips/types";

function toIso(value: Timestamp | undefined): string {
  return (value ?? Timestamp.now()).toDate().toISOString();
}

function mediaCollection(tripId: string) {
  const { db } = getFirebaseClient();
  return collection(db, "trips", tripId, "media");
}

function mediaFromDoc(id: string, data: DocumentData): TripMedia {
  return {
    id,
    stopId: data.stopId,
    kind: data.kind,
    storagePath: data.storagePath,
    url: data.url,
    contentType: data.contentType,
    size: data.size,
    caption: data.caption ?? undefined,
    order: data.order ?? 0,
    createdAt: toIso(data.createdAt),
  };
}

function kindFromContentType(contentType: string): MediaKind {
  return contentType.startsWith("video/") ? "video" : "photo";
}

/** Uploads a photo/video to Storage (path matches storage.rules) and records its metadata in Firestore. */
export async function uploadMedia(
  uid: string,
  tripId: string,
  stopId: string,
  file: File,
): Promise<string> {
  const { storage } = getFirebaseClient();
  const fileName = `${Date.now()}-${file.name}`;
  const storagePath = `users/${uid}/trips/${tripId}/media/${fileName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, file, { contentType: file.type });
  const url = await getDownloadURL(storageRef);

  const existing = await getDocs(query(mediaCollection(tripId), where("stopId", "==", stopId)));
  const nextOrder = existing.docs.reduce(
    (max, docSnap) => Math.max(max, (docSnap.data().order as number | undefined) ?? -1),
    -1,
  ) + 1;

  const parsed = mediaInputSchema.parse({
    stopId,
    kind: kindFromContentType(file.type),
    storagePath,
    url,
    contentType: file.type,
    size: file.size,
    order: nextOrder,
  });

  const docRef = await addDoc(mediaCollection(tripId), {
    ...parsed,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export function subscribeMedia(
  tripId: string,
  stopId: string,
  onChange: (media: TripMedia[]) => void,
): Unsubscribe {
  const mediaQuery = query(
    mediaCollection(tripId),
    where("stopId", "==", stopId),
    orderBy("order", "asc"),
  );
  return onSnapshot(mediaQuery, (snap) => {
    onChange(snap.docs.map((docSnap) => mediaFromDoc(docSnap.id, docSnap.data())));
  });
}

/** Deletes a media item's Storage object and Firestore record. */
export async function deleteMedia(tripId: string, media: TripMedia): Promise<void> {
  const { storage, db } = getFirebaseClient();
  await deleteObject(ref(storage, media.storagePath));
  await deleteDoc(doc(db, "trips", tripId, "media", media.id));
}

/** Swaps display order with the adjacent item in `orderedMedia` (must already be sorted by `order`). */
export async function moveMedia(
  tripId: string,
  orderedMedia: TripMedia[],
  mediaId: string,
  direction: "back" | "forward",
): Promise<void> {
  const index = orderedMedia.findIndex((item) => item.id === mediaId);
  if (index === -1) return;
  const swapIndex = direction === "back" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= orderedMedia.length) return;

  const { db } = getFirebaseClient();
  const current = orderedMedia[index];
  const swapWith = orderedMedia[swapIndex];
  await Promise.all([
    updateDoc(doc(db, "trips", tripId, "media", current.id), { order: swapWith.order }),
    updateDoc(doc(db, "trips", tripId, "media", swapWith.id), { order: current.order }),
  ]);
}
