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
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { resolveSegmentRoute } from "@/features/trips/routing";
import {
  segmentInputSchema,
  stopInputSchema,
  tripInputSchema,
  type GeoPoint,
  type RouteGeoJson,
  type TransportMode,
  type Trip,
  type TripSegment,
  type TripStop,
} from "@/features/trips/types";

function toIso(value: Timestamp | undefined): string {
  return (value ?? Timestamp.now()).toDate().toISOString();
}

// Firestore rejects arrays nested directly inside arrays, but RouteGeoJson's
// `coordinates` is an array of [lng, lat] tuples. Store each pair as a map
// instead, and convert back to tuples when reading.
function toFirestoreRoute(route: RouteGeoJson): DocumentData {
  return {
    type: route.type,
    coordinates: route.coordinates.map(([lng, lat]) => ({ lng, lat })),
  };
}

function fromFirestoreRoute(data: DocumentData | undefined): RouteGeoJson | undefined {
  if (!data) return undefined;
  const coordinates = (data.coordinates as Array<{ lng: number; lat: number }>).map(
    ({ lng, lat }): [number, number] => [lng, lat],
  );
  return { type: "LineString", coordinates };
}

function tripsCollection() {
  const { db } = getFirebaseClient();
  return collection(db, "trips");
}

function stopsCollection(tripId: string) {
  const { db } = getFirebaseClient();
  return collection(db, "trips", tripId, "stops");
}

function segmentsCollection(tripId: string) {
  const { db } = getFirebaseClient();
  return collection(db, "trips", tripId, "segments");
}

function tripFromDoc(id: string, data: DocumentData): Trip {
  return {
    id,
    ownerId: data.ownerId,
    title: data.title,
    description: data.description ?? undefined,
    visibility: data.visibility,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function stopFromDoc(id: string, data: DocumentData): TripStop {
  return {
    id,
    title: data.title,
    position: data.position,
    order: data.order,
    arrivedAt: data.arrivedAt ?? undefined,
  };
}

function segmentFromDoc(id: string, data: DocumentData): TripSegment {
  return {
    id,
    fromStopId: data.fromStopId,
    toStopId: data.toStopId,
    transportMode: data.transportMode,
    iconId: data.iconId,
    iconColor: data.iconColor ?? undefined,
    iconScale: data.iconScale ?? undefined,
    iconCount: data.iconCount ?? 1,
    routeGeoJson: fromFirestoreRoute(data.routeGeoJson),
  };
}

async function touchTrip(tripId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, "trips", tripId), { updatedAt: serverTimestamp() });
}

export async function updateTrip(
  tripId: string,
  patch: Partial<Pick<Trip, "title" | "description" | "visibility">>,
): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, "trips", tripId), { ...patch, updatedAt: serverTimestamp() });
}

export async function createTrip(ownerId: string, title: string): Promise<string> {
  const input = tripInputSchema.parse({ title, visibility: "private" });
  const ref = await addDoc(tripsCollection(), {
    ownerId,
    title: input.title,
    visibility: input.visibility,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function listTripsByOwner(ownerId: string): Promise<Trip[]> {
  const tripsQuery = query(
    tripsCollection(),
    where("ownerId", "==", ownerId),
    orderBy("updatedAt", "desc"),
  );
  const snapshot = await getDocs(tripsQuery);
  return snapshot.docs.map((docSnap) => tripFromDoc(docSnap.id, docSnap.data()));
}

export function subscribeTrip(
  tripId: string,
  onChange: (trip: Trip | null) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(doc(db, "trips", tripId), (snap) => {
    onChange(snap.exists() ? tripFromDoc(snap.id, snap.data()) : null);
  });
}

export function subscribeStops(
  tripId: string,
  onChange: (stops: TripStop[]) => void,
): Unsubscribe {
  const stopsQuery = query(stopsCollection(tripId), orderBy("order", "asc"));
  return onSnapshot(stopsQuery, (snap) => {
    onChange(snap.docs.map((docSnap) => stopFromDoc(docSnap.id, docSnap.data())));
  });
}

export async function addStop(
  tripId: string,
  input: { title: string; position: GeoPoint; arrivedAt?: string },
  currentStopCount: number,
): Promise<string> {
  const parsed = stopInputSchema.parse(input);
  const ref = await addDoc(stopsCollection(tripId), {
    title: parsed.title,
    position: parsed.position,
    arrivedAt: parsed.arrivedAt ?? null,
    order: currentStopCount,
  });
  await touchTrip(tripId);
  return ref.id;
}

export async function updateStop(
  tripId: string,
  stopId: string,
  patch: Partial<Pick<TripStop, "title" | "position" | "arrivedAt" | "order">>,
): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, "trips", tripId, "stops", stopId), patch);
  await touchTrip(tripId);
}

export async function deleteStop(tripId: string, stopId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await deleteDoc(doc(db, "trips", tripId, "stops", stopId));
  await touchTrip(tripId);
}

export function subscribeSegments(
  tripId: string,
  onChange: (segments: TripSegment[]) => void,
): Unsubscribe {
  return onSnapshot(segmentsCollection(tripId), (snap) => {
    onChange(snap.docs.map((docSnap) => segmentFromDoc(docSnap.id, docSnap.data())));
  });
}

/** Creates (or updates, when segmentId is given) the segment between two stops. */
export async function upsertSegment(
  tripId: string,
  segmentId: string | null,
  input: {
    fromStopId: string;
    toStopId: string;
    fromPosition: GeoPoint;
    toPosition: GeoPoint;
    transportMode: TransportMode;
    iconId: string;
    iconColor?: string;
    iconScale?: number;
    iconCount?: number;
  },
): Promise<string> {
  const parsed = segmentInputSchema.parse(input);
  const routeGeoJson = await resolveSegmentRoute(
    input.transportMode,
    input.fromPosition,
    input.toPosition,
  );
  const { db } = getFirebaseClient();
  const ref = segmentId
    ? doc(db, "trips", tripId, "segments", segmentId)
    : doc(segmentsCollection(tripId));
  await setDoc(ref, { ...parsed, routeGeoJson: toFirestoreRoute(routeGeoJson) });
  await touchTrip(tripId);
  return ref.id;
}

export async function deleteSegment(tripId: string, segmentId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await deleteDoc(doc(db, "trips", tripId, "segments", segmentId));
  await touchTrip(tripId);
}
