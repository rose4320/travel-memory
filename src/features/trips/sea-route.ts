import searoute from "searoute-js";
import type { GeoPoint, RouteGeoJson } from "@/features/trips/types";

function toPointFeature(point: GeoPoint) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Point" as const,
      coordinates: [point.longitude, point.latitude] as [number, number],
    },
  };
}

/**
 * Computes a shipping-lane-following sea route between two coastal points using
 * searoute-js's offline maritime network. Pure and network-free (no fetch), so
 * it is safe to unit test directly and to call from a server Route Handler.
 * Returns null when searoute-js cannot find a path (e.g. an inland point far
 * from any snappable sea lane) — callers should fall back to another route.
 */
export function computeSeaRoute(from: GeoPoint, to: GeoPoint): RouteGeoJson | null {
  const route = searoute(toPointFeature(from), toPointFeature(to));
  if (!route) return null;

  return {
    type: "LineString",
    coordinates: route.geometry.coordinates as Array<[number, number]>,
  };
}
