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

// scripts/bundle-remotion.mjs copies the build-time-resolved native
// compositor binary here (out of node_modules, which Vercel's
// outputFileTracingIncludes doesn't reliably ship) and chmods it (fs.cp()
// doesn't preserve the source's executable bit).
const BINARIES_DIRECTORY = path.join(process.cwd(), ".remotion-runtime", "compositor");

/**
 * Resolves the headless browser Remotion should launch. Locally (Windows/Mac
 * dev), `undefined` lets Remotion fall back to its own auto-downloaded/cached
 * Chrome Headless Shell, same as always. On Vercel (Linux), that same shell
 * fails to launch — the Functions runtime is missing shared libraries (e.g.
 * libnspr4.so) a normal Linux desktop/server would have, the well-known
 * Chromium-on-Lambda problem — so @sparticuz/chromium is used instead: a
 * Chromium build bundled with everything that environment lacks, which
 * self-extracts to /tmp on first use — from a `bin/` directory copied to
 * .remotion-runtime/chromium-bin at build time (same node_modules-tracing
 * problem as the compositor binary), passed explicitly rather than relying
 * on the package's own default lookup relative to its node_modules location.
 */
async function resolveBrowserExecutable(): Promise<string | undefined> {
  if (process.platform !== "linux") return undefined;
  const chromium = (await import("@sparticuz/chromium")).default;
  return chromium.executablePath(path.join(process.cwd(), ".remotion-runtime", "chromium-bin"));
}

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

  const browserExecutable = await resolveBrowserExecutable();

  const composition = await selectComposition({
    serveUrl: BUNDLE_DIR,
    id: "TripVideo",
    inputProps,
    browserExecutable,
    binariesDirectory: BINARIES_DIRECTORY,
  });

  const codec = format === "gif" ? "gif" : "h264";
  const result = await renderMedia({
    serveUrl: BUNDLE_DIR,
    composition,
    codec,
    outputLocation: null,
    licenseKey: null,
    browserExecutable,
    binariesDirectory: BINARIES_DIRECTORY,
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
