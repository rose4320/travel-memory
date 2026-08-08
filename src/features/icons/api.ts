import {
  addDoc,
  collection,
  getDocs,
  query,
  where,
  type DocumentData,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseClient } from "@/lib/firebase/client";
import type { TravelIcon } from "@/features/icons/catalog";
import type { TransportMode } from "@/features/trips/types";

function iconFromDoc(id: string, data: DocumentData): TravelIcon {
  return {
    id,
    name: data.name,
    mode: data.mode,
    assetUrl: data.assetUrl,
    assetUrlAlt: data.assetUrlAlt ?? undefined,
    builtIn: data.builtIn ?? false,
    status: data.status,
    ownerId: data.ownerId ?? undefined,
  };
}

/**
 * Reads the active icon catalog from Firestore (built-ins seeded via
 * scripts/seed-icons.mjs, custom icons via uploadCustomIcon).
 *
 * Issues two separate queries rather than one `where("status","==","active")`
 * query: Firestore only allows a list query when its security rule can be
 * proven from the query's own `where` clauses. Our rule is
 * `status == 'active' && (builtIn == true || (signedIn() && ownerId == uid))`,
 * an OR the query can't prove with a single status filter, so Firestore
 * rejects the whole list — filtering by `builtIn`/`ownerId` too satisfies
 * each branch on its own.
 */
export async function listActiveIcons(uid?: string): Promise<TravelIcon[]> {
  const { db } = getFirebaseClient();
  const iconsRef = collection(db, "icons");

  const queries = [query(iconsRef, where("status", "==", "active"), where("builtIn", "==", true))];
  if (uid) {
    queries.push(
      query(iconsRef, where("status", "==", "active"), where("ownerId", "==", uid)),
    );
  }

  const snapshots = await Promise.all(queries.map((q) => getDocs(q)));
  const icons = new Map<string, TravelIcon>();
  for (const snapshot of snapshots) {
    for (const docSnap of snapshot.docs) {
      icons.set(docSnap.id, iconFromDoc(docSnap.id, docSnap.data()));
    }
  }
  return Array.from(icons.values());
}

async function uploadIconFile(uid: string, file: File): Promise<string> {
  const { storage } = getFirebaseClient();
  const storagePath = `users/${uid}/icons/${Date.now()}-${file.name}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

/**
 * Uploads a user's own icon image(s) and registers it for the given
 * transport mode. `altFile` is the alternating sprite (e.g. the other
 * footprint) for modes whose orientation behavior is "alternate-steps"
 * (currently just "walk") — omit it for every other mode.
 */
export async function uploadCustomIcon(
  uid: string,
  mode: TransportMode,
  file: File,
  altFile?: File,
): Promise<string> {
  const { db } = getFirebaseClient();
  const [assetUrl, assetUrlAlt] = await Promise.all([
    uploadIconFile(uid, file),
    altFile ? uploadIconFile(uid, altFile) : Promise.resolve(undefined),
  ]);

  const docRef = await addDoc(collection(db, "icons"), {
    name: file.name,
    mode,
    assetUrl,
    ...(assetUrlAlt ? { assetUrlAlt } : {}),
    builtIn: false,
    status: "active",
    ownerId: uid,
  });
  return docRef.id;
}
