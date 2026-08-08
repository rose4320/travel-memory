import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { buildStaticMapUrl } from "@/features/video/static-map";
import { exportPresets, type ExportPreset } from "@/features/video/export-settings";
import type {
  TripVideoProps,
  TripVideoSegment,
  TripVideoStop,
} from "@/remotion/TripVideo";
import type { ExportFormat, RouteGeoJson, TransportMode } from "@/features/trips/types";

const BUNDLE_DIR = path.join(process.cwd(), ".remotion-bundle");

type StopDoc = {
  id: string;
  title: string;
  position: { latitude: number; longitude: number };
};

type SegmentDoc = {
  id: string;
  fromStopId: string;
  toStopId: string;
  transportMode: TransportMode;
  iconId: string;
  routeGeoJson?: { coordinates: Array<{ lng: number; lat: number }> };
};

export type RenderTripVideoResult = {
  downloadUrl: string;
  contentType: string;
};

/** Reads a trip's data via the Admin SDK, renders it with Remotion, and uploads the result to Storage. */
export async function renderTripVideo(
  tripId: string,
  ownerId: string,
  exportId: string,
  format: ExportFormat,
  preset: ExportPreset,
): Promise<RenderTripVideoResult> {
  const { db, storage } = getFirebaseAdmin();

  const [stopsSnap, segmentsSnap, mediaSnap, iconsSnap] = await Promise.all([
    db.collection("trips").doc(tripId).collection("stops").orderBy("order", "asc").get(),
    db.collection("trips").doc(tripId).collection("segments").get(),
    db.collection("trips").doc(tripId).collection("media").get(),
    db.collection("icons").get(),
  ]);

  const stopsData: StopDoc[] = stopsSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<StopDoc, "id">),
  }));
  const segmentsData: SegmentDoc[] = segmentsSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<SegmentDoc, "id">),
  }));
  const orderedPhotos = mediaSnap.docs
    .map((doc) => doc.data())
    .filter((data) => data.kind === "photo")
    .sort((a, b) => ((a.order as number | undefined) ?? 0) - ((b.order as number | undefined) ?? 0));
  const mediaByStop = new Map<string, string[]>();
  for (const data of orderedPhotos) {
    const urls = mediaByStop.get(data.stopId) ?? [];
    urls.push(data.url);
    mediaByStop.set(data.stopId, urls);
  }
  const iconsById = new Map(iconsSnap.docs.map((doc) => [doc.id, doc.data()]));

  const stops: TripVideoStop[] = stopsData.map((stop) => ({
    id: stop.id,
    title: stop.title,
    photoUrls: mediaByStop.get(stop.id) ?? [],
  }));

  const segments: TripVideoSegment[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const fromId = stops[i].id;
    const toId = stops[i + 1].id;
    const segment = segmentsData.find((s) => s.fromStopId === fromId && s.toStopId === toId);
    if (!segment?.routeGeoJson) continue;
    const icon = iconsById.get(segment.iconId);
    const coordinates = segment.routeGeoJson.coordinates.map(
      ({ lng, lat }): [number, number] => [lng, lat],
    );
    segments.push({
      id: segment.id,
      coordinates,
      transportMode: segment.transportMode as TransportMode,
      iconAssetUrl: (icon?.assetUrl as string | undefined) ?? "",
      iconAssetUrlAlt: icon?.assetUrlAlt as string | undefined,
    });
  }

  const { width, height, fps } = exportPresets[preset];
  const routeCoordinates: RouteGeoJson[] = segments.map((s) => ({
    type: "LineString",
    coordinates: s.coordinates,
  }));
  const { url: staticMapUrl, frame: mapFrame } = buildStaticMapUrl(
    stopsData.map((stop) => ({
      latitude: stop.position.latitude,
      longitude: stop.position.longitude,
    })),
    routeCoordinates,
    width,
    height,
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "",
  );

  const inputProps: TripVideoProps = {
    title: "Travel Memory",
    stops,
    segments,
    staticMapUrl,
    mapFrame,
    width,
    height,
    fps,
  };

  const composition = await selectComposition({
    serveUrl: BUNDLE_DIR,
    id: "TripVideo",
    inputProps,
  });

  const codec = format === "gif" ? "gif" : "h264";
  const result = await renderMedia({
    serveUrl: BUNDLE_DIR,
    composition,
    codec,
    outputLocation: null,
    licenseKey: null,
  });

  if (!result.buffer) {
    throw new Error("Remotion render produced no output buffer");
  }

  const extension = format === "gif" ? "gif" : "mp4";
  const storagePath = `users/${ownerId}/trips/${tripId}/exports/${exportId}.${extension}`;
  const bucket = storage.bucket();
  const file = bucket.file(storagePath);
  await file.save(result.buffer, { contentType: result.contentType });

  const [downloadUrl] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  return { downloadUrl, contentType: result.contentType };
}
