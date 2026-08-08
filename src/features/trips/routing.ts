import { buildGreatCircleRoute } from "@/features/trips/geo";
import { fetchRoadRoute } from "@/features/map/directions";
import type { GeoPoint, RouteGeoJson, TransportMode } from "@/features/trips/types";

async function fetchSeaRoute(from: GeoPoint, to: GeoPoint): Promise<RouteGeoJson | null> {
  try {
    const response = await fetch("/api/routes/sea", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, to }),
    });
    if (!response.ok) return null;

    const data = (await response.json()) as { routeGeoJson: RouteGeoJson | null };
    return data.routeGeoJson;
  } catch {
    return null;
  }
}

/**
 * Resolves the route geometry for a segment based on its transport mode.
 * Every branch is guaranteed to resolve (never reject), so callers never need
 * to special-case a failed external lookup — degraded connectivity or a
 * missing route simply falls back to an accurate great-circle path.
 *
 * Train has no viable public worldwide rail-line API, so it deliberately
 * reuses the road route as an approximation rather than literal track.
 */
export async function resolveSegmentRoute(
  mode: TransportMode,
  from: GeoPoint,
  to: GeoPoint,
): Promise<RouteGeoJson> {
  switch (mode) {
    case "plane":
      return buildGreatCircleRoute(from, to);
    case "walk":
      return (await fetchRoadRoute(from, to, "walking")) ?? buildGreatCircleRoute(from, to);
    case "bus":
    case "taxi":
    case "motorcycle":
    case "train":
      return (await fetchRoadRoute(from, to, "driving")) ?? buildGreatCircleRoute(from, to);
    case "ship":
      return (await fetchSeaRoute(from, to)) ?? buildGreatCircleRoute(from, to);
    default: {
      // Compile-time exhaustiveness check: fails to build if TransportMode gains a case above.
      const exhaustiveCheck: never = mode;
      throw new Error(`Unhandled transport mode: ${String(exhaustiveCheck)}`);
    }
  }
}
