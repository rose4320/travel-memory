import { describe, expect, it } from "vitest";
import {
  bearingBetween,
  buildGreatCircleRoute,
  buildStraightLineRoute,
  evenlySpacedPointsAlongRoute,
  interpolateAlongRoute,
} from "@/features/trips/geo";

describe("bearingBetween", () => {
  it("points north when moving to higher latitude at the same longitude", () => {
    const bearing = bearingBetween(
      { latitude: 0, longitude: 0 },
      { latitude: 10, longitude: 0 },
    );
    expect(bearing).toBeCloseTo(0, 5);
  });

  it("points east when moving to higher longitude at the equator", () => {
    const bearing = bearingBetween(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 10 },
    );
    expect(bearing).toBeCloseTo(90, 5);
  });
});

describe("buildStraightLineRoute", () => {
  it("starts and ends exactly at the given stops", () => {
    const from = { latitude: 35.68, longitude: 139.77 };
    const to = { latitude: 48.86, longitude: 2.35 };
    const route = buildStraightLineRoute(from, to);

    expect(route.type).toBe("LineString");
    expect(route.coordinates[0]).toEqual([from.longitude, from.latitude]);
    expect(route.coordinates[route.coordinates.length - 1]).toEqual([
      to.longitude,
      to.latitude,
    ]);
    expect(route.coordinates.length).toBeGreaterThan(2);
  });
});

describe("buildGreatCircleRoute", () => {
  it("starts and ends exactly at the given stops", () => {
    const from = { latitude: 35.68, longitude: 139.77 };
    const to = { latitude: 37.77, longitude: -122.42 };
    const route = buildGreatCircleRoute(from, to);

    expect(route.type).toBe("LineString");
    expect(route.coordinates[0]).toEqual([from.longitude, from.latitude]);
    expect(route.coordinates[route.coordinates.length - 1]).toEqual([
      to.longitude,
      to.latitude,
    ]);
    expect(route.coordinates.length).toBeGreaterThan(2);
  });

  it("bows toward the pole relative to the straight-line lerp for a long east-west hop", () => {
    const from = { latitude: 40, longitude: -100 };
    const to = { latitude: 40, longitude: 100 };

    const greatCircle = buildGreatCircleRoute(from, to);
    const straight = buildStraightLineRoute(from, to);

    const midGreatCircle = greatCircle.coordinates[Math.floor(greatCircle.coordinates.length / 2)];
    const midStraight = straight.coordinates[Math.floor(straight.coordinates.length / 2)];

    expect(midGreatCircle[1]).toBeGreaterThan(midStraight[1]);
  });

  it("falls back to a straight line for coincident points instead of dividing by zero", () => {
    const point = { latitude: 12.3, longitude: 45.6 };
    const route = buildGreatCircleRoute(point, point);

    expect(route.coordinates.every((coord) => Number.isFinite(coord[0]) && Number.isFinite(coord[1]))).toBe(
      true,
    );
  });
});

describe("evenlySpacedPointsAlongRoute", () => {
  const coordinates: Array<[number, number]> = [
    [0, 0],
    [10, 0],
  ];

  it("returns the midpoint when count is 1", () => {
    const [point] = evenlySpacedPointsAlongRoute(coordinates, 1);
    expect(point.position.longitude).toBeCloseTo(5, 5);
  });

  it("returns count ascending points spanning the route", () => {
    const points = evenlySpacedPointsAlongRoute(coordinates, 4);
    expect(points).toHaveLength(4);
    const longitudes = points.map((p) => p.position.longitude);
    expect(longitudes).toEqual([...longitudes].sort((a, b) => a - b));
    expect(longitudes[0]).toBeGreaterThan(0);
    expect(longitudes[longitudes.length - 1]).toBeLessThan(10);
  });
});

describe("interpolateAlongRoute", () => {
  const coordinates: Array<[number, number]> = [
    [0, 0],
    [10, 0],
  ];

  it("returns the start position at t=0", () => {
    const result = interpolateAlongRoute(coordinates, 0);
    expect(result.position.latitude).toBeCloseTo(0, 5);
    expect(result.position.longitude).toBeCloseTo(0, 5);
  });

  it("returns the end position at t=1", () => {
    const result = interpolateAlongRoute(coordinates, 1);
    expect(result.position.latitude).toBeCloseTo(0, 5);
    expect(result.position.longitude).toBeCloseTo(10, 5);
  });

  it("returns the midpoint at t=0.5", () => {
    const result = interpolateAlongRoute(coordinates, 0.5);
    expect(result.position.longitude).toBeCloseTo(5, 1);
  });

  it("clamps t outside of the 0-1 range", () => {
    const below = interpolateAlongRoute(coordinates, -1);
    const above = interpolateAlongRoute(coordinates, 2);
    expect(below.position.longitude).toBeCloseTo(0, 5);
    expect(above.position.longitude).toBeCloseTo(10, 5);
  });
});
