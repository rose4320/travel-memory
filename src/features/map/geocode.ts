import { getPublicEnv } from "@/lib/env";
import type { GeoPoint } from "@/features/trips/types";

export type GeocodeResult = {
  name: string;
  position: GeoPoint;
};

/** Resolves a free-text place name to coordinates via the Mapbox Geocoding API. */
export async function geocodePlace(query: string): Promise<GeocodeResult | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const env = getPublicEnv();
  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(trimmed)}.json`,
  );
  url.searchParams.set("access_token", env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN);
  url.searchParams.set("limit", "1");

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`Mapbox geocoding failed with status ${response.status}`);
  }

  const data = (await response.json()) as {
    features?: Array<{ place_name: string; center: [number, number] }>;
  };
  const feature = data.features?.[0];
  if (!feature) return null;

  const [longitude, latitude] = feature.center;
  return { name: feature.place_name, position: { latitude, longitude } };
}
