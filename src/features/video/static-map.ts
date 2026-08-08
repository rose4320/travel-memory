import type { GeoPoint, RouteGeoJson } from "@/features/trips/types";
import type { StaticMapFrame } from "@/features/video/map-projection";

const TILE_SIZE = 512;
const MAX_ZOOM = 16;
const MIN_ZOOM = 1;

function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

function latToWorldY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    2 ** zoom
  );
}

/**
 * Finds the highest zoom (matching Mapbox's Web Mercator tiling) at which all
 * given points fit within width/height minus padding, centered on their
 * bounding box midpoint. Mirrors what Mapbox GL's `fitBounds` computes, but
 * done manually since this frames a static (non-interactive) image.
 */
export function computeBoundsFit(
  points: GeoPoint[],
  width: number,
  height: number,
  paddingPx = 60,
): { center: GeoPoint; zoom: number } {
  const lngs = points.map((p) => p.longitude);
  const lats = points.map((p) => p.latitude);
  const west = Math.min(...lngs);
  const east = Math.max(...lngs);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const center: GeoPoint = { longitude: (west + east) / 2, latitude: (south + north) / 2 };

  const availableWidth = Math.max(1, width - paddingPx * 2);
  const availableHeight = Math.max(1, height - paddingPx * 2);

  let zoom = MAX_ZOOM;
  for (; zoom > MIN_ZOOM; zoom -= 0.1) {
    const boxWidth = Math.abs(lngToWorldX(east, zoom) - lngToWorldX(west, zoom));
    const boxHeight = Math.abs(latToWorldY(south, zoom) - latToWorldY(north, zoom));
    if (boxWidth <= availableWidth && boxHeight <= availableHeight) break;
  }

  return { center, zoom: Math.round(zoom * 10) / 10 };
}

/** Encodes points as a Google/Mapbox polyline (precision 1e5, lat,lng pairs). */
export function encodePolyline(points: GeoPoint[]): string {
  let result = "";
  let prevLat = 0;
  let prevLng = 0;

  for (const point of points) {
    const lat = Math.round(point.latitude * 1e5);
    const lng = Math.round(point.longitude * 1e5);
    result += encodeSignedNumber(lat - prevLat) + encodeSignedNumber(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return result;
}

function encodeSignedNumber(num: number): string {
  let sgnNum = num << 1;
  if (num < 0) sgnNum = ~sgnNum;
  return encodeNumber(sgnNum);
}

function encodeNumber(num: number): string {
  let value = num;
  let result = "";
  while (value >= 0x20) {
    result += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
    value >>= 5;
  }
  result += String.fromCharCode(value + 63);
  return result;
}

export type StaticMapResult = {
  url: string;
  frame: StaticMapFrame;
};

/** Builds a Mapbox Static Images API URL framing the trip's stops with the routes drawn in. */
export function buildStaticMapUrl(
  stops: GeoPoint[],
  routes: RouteGeoJson[],
  width: number,
  height: number,
  accessToken: string,
): StaticMapResult {
  const allPoints = [...stops, ...routes.flatMap((r) => r.coordinates.map(([lng, lat]) => ({ longitude: lng, latitude: lat })))];
  const { center, zoom } = computeBoundsFit(allPoints.length > 0 ? allPoints : [{ latitude: 0, longitude: 0 }], width, height);

  const overlays = routes
    .map((route) => {
      const path = encodePolyline(route.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng })));
      return `path-3+ff785a-0.9(${encodeURIComponent(path)})`;
    })
    .join(",");

  const overlaySegment = overlays.length > 0 ? `${overlays}/` : "";
  const url =
    `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${overlaySegment}` +
    `${center.longitude},${center.latitude},${zoom}/${width}x${height}` +
    `?access_token=${accessToken}`;

  return { url, frame: { center, zoom, width, height } };
}
