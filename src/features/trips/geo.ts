import type { GeoPoint, RouteGeoJson } from "@/features/trips/types";

const EARTH_RADIUS_KM = 6371;
const STRAIGHT_LINE_STEPS = 32;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing in degrees (0-360, 0 = north) from a to b. */
export function bearingBetween(a: GeoPoint, b: GeoPoint): number {
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const dLon = toRadians(b.longitude - a.longitude);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

/** Builds a straight (linearly interpolated) route between two stops as GeoJSON. */
export function buildStraightLineRoute(a: GeoPoint, b: GeoPoint): RouteGeoJson {
  const coordinates: Array<[number, number]> = [];
  for (let step = 0; step <= STRAIGHT_LINE_STEPS; step += 1) {
    if (step === STRAIGHT_LINE_STEPS) {
      coordinates.push([b.longitude, b.latitude]);
      break;
    }
    const t = step / STRAIGHT_LINE_STEPS;
    const latitude = a.latitude + (b.latitude - a.latitude) * t;
    const longitude = a.longitude + (b.longitude - a.longitude) * t;
    coordinates.push([longitude, latitude]);
  }
  return { type: "LineString", coordinates };
}

const GREAT_CIRCLE_STEPS = 64;

/** Builds an accurate great-circle (spherical slerp) route between two stops as GeoJSON. */
export function buildGreatCircleRoute(
  a: GeoPoint,
  b: GeoPoint,
  steps: number = GREAT_CIRCLE_STEPS,
): RouteGeoJson {
  const lat1 = toRadians(a.latitude);
  const lon1 = toRadians(a.longitude);
  const lat2 = toRadians(b.latitude);
  const lon2 = toRadians(b.longitude);

  const angularDistance =
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin((lat2 - lat1) / 2) ** 2 +
            Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2,
        ),
      ),
    );

  // Coincident or exactly antipodal points have no unique great-circle path.
  if (angularDistance < 1e-12 || Math.abs(Math.PI - angularDistance) < 1e-9) {
    return buildStraightLineRoute(a, b);
  }

  const coordinates: Array<[number, number]> = [];
  for (let step = 0; step <= steps; step += 1) {
    const f = step / steps;
    const A = Math.sin((1 - f) * angularDistance) / Math.sin(angularDistance);
    const B = Math.sin(f * angularDistance) / Math.sin(angularDistance);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
    const lon = Math.atan2(y, x);
    coordinates.push([toDegrees(lon), toDegrees(lat)]);
  }
  coordinates[0] = [a.longitude, a.latitude];
  coordinates[coordinates.length - 1] = [b.longitude, b.latitude];

  return { type: "LineString", coordinates };
}

export type RoutePosition = {
  position: GeoPoint;
  bearingDeg: number;
};

/**
 * Walks a distance-weighted point t (0-1) along a LineString's coordinates
 * and returns the interpolated position plus the heading at that point.
 */
export function interpolateAlongRoute(
  coordinates: Array<[number, number]>,
  t: number,
): RoutePosition {
  if (coordinates.length < 2) {
    throw new Error("interpolateAlongRoute requires at least two coordinates");
  }
  const clampedT = Math.min(1, Math.max(0, t));

  const points = coordinates.map(
    ([longitude, latitude]): GeoPoint => ({ latitude, longitude }),
  );

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const length = haversineDistanceKm(points[i], points[i + 1]);
    segmentLengths.push(length);
    totalLength += length;
  }

  if (totalLength === 0) {
    return { position: points[0], bearingDeg: bearingBetween(points[0], points[1]) };
  }

  const targetDistance = totalLength * clampedT;
  let coveredDistance = 0;

  for (let i = 0; i < segmentLengths.length; i += 1) {
    const segmentLength = segmentLengths[i];
    if (targetDistance <= coveredDistance + segmentLength || i === segmentLengths.length - 1) {
      const localT = segmentLength === 0 ? 0 : (targetDistance - coveredDistance) / segmentLength;
      const from = points[i];
      const to = points[i + 1];
      const clampedLocalT = Math.min(1, Math.max(0, localT));
      return {
        position: {
          latitude: from.latitude + (to.latitude - from.latitude) * clampedLocalT,
          longitude: from.longitude + (to.longitude - from.longitude) * clampedLocalT,
        },
        bearingDeg: bearingBetween(from, to),
      };
    }
    coveredDistance += segmentLength;
  }

  const last = points[points.length - 1];
  const secondLast = points[points.length - 2];
  return { position: last, bearingDeg: bearingBetween(secondLast, last) };
}

/**
 * Distributes `count` positions evenly along a route, each centered within its
 * share of the path (t = (i + 0.5) / count), for stamping repeated icons.
 */
export function evenlySpacedPointsAlongRoute(
  coordinates: Array<[number, number]>,
  count: number,
): RoutePosition[] {
  const safeCount = Math.max(1, Math.floor(count));
  const points: RoutePosition[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    points.push(interpolateAlongRoute(coordinates, (i + 0.5) / safeCount));
  }
  return points;
}
