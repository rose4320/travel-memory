import { describe, expect, it } from "vitest";
import { computeSeaRoute } from "@/features/trips/sea-route";

describe("computeSeaRoute", () => {
  it("returns a LineString following the maritime network between two coastal points", () => {
    const tokyoBay = { latitude: 35.68, longitude: 139.77 };
    const sanFranciscoBay = { latitude: 37.77, longitude: -122.42 };

    const route = computeSeaRoute(tokyoBay, sanFranciscoBay);

    expect(route).not.toBeNull();
    expect(route?.type).toBe("LineString");
    expect(route?.coordinates.length).toBeGreaterThan(1);
    for (const [longitude, latitude] of route?.coordinates ?? []) {
      expect(Number.isFinite(longitude)).toBe(true);
      expect(Number.isFinite(latitude)).toBe(true);
    }
  });
});
