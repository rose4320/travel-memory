import {
  collection,
  onSnapshot,
  orderBy,
  query,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import type { ExportFormat, TripExport } from "@/features/trips/types";
import type { ExportPreset } from "@/features/video/export-settings";

function exportFromDoc(id: string, data: DocumentData): TripExport {
  return {
    id,
    format: data.format,
    preset: data.preset,
    status: data.status,
    downloadUrl: data.downloadUrl ?? undefined,
    error: data.error ?? undefined,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function subscribeExports(
  tripId: string,
  onChange: (exports: TripExport[]) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const exportsQuery = query(
    collection(db, "trips", tripId, "exports"),
    orderBy("createdAt", "desc"),
  );
  return onSnapshot(exportsQuery, (snap) => {
    onChange(snap.docs.map((docSnap) => exportFromDoc(docSnap.id, docSnap.data())));
  });
}

/** Triggers a server-side MP4/GIF render for the trip. Resolves once rendering finishes. */
export async function startExport(
  tripId: string,
  format: ExportFormat,
  preset: ExportPreset,
): Promise<void> {
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new Error("not signed in");

  const idToken = await user.getIdToken();
  const response = await fetch(`/api/trips/${tripId}/export`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ format, preset }),
  });
  if (!response.ok) {
    throw new Error(`Export request failed with status ${response.status}`);
  }
}
