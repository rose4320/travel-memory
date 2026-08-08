import { getPublicEnv } from "@/lib/env";
import type { GeoPoint, RouteGeoJson } from "@/features/trips/types";

export type RoadProfile = "walking" | "driving";

/**
 * Resolves a real road-following route between two points via the Mapbox
 * Directions API. Returns null (never throws) when no route is found or the
 * request fails for any reason (offline, DNS, non-200, empty response) so
 * callers can fall back to another route without special-casing errors.
 */
export async function fetchRoadRoute(
  from: GeoPoint,
  to: GeoPoint,
  profile: RoadProfile,
): Promise<RouteGeoJson | null> {
  try {
    const env = getPublicEnv();
    const coordinates = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`;
    const url = new URL(
      `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}`,
    );
    url.searchParams.set("geometries", "geojson");
    url.searchParams.set("overview", "full");
    url.searchParams.set("access_token", env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN);

    const response = await fetch(url.toString());
    if (!response.ok) return null;

    const data = (await response.json()) as {
      routes?: Array<{ geometry: { type: "LineString"; coordinates: Array<[number, number]> } }>;
    };
    const route = data.routes?.[0];
    if (!route) return null;

    return { type: "LineString", coordinates: route.geometry.coordinates };
  } catch {
    return null;
  }
}
