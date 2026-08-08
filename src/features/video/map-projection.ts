import type { GeoPoint } from "@/features/trips/types";

const TILE_SIZE = 512;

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

export type StaticMapFrame = {
  center: GeoPoint;
  zoom: number;
  width: number;
  height: number;
};

/**
 * Converts a lng/lat into a pixel offset within a Mapbox Static Images API
 * image produced with the given center/zoom/dimensions. Mapbox Static
 * Images uses 2x tiles (512px) internally at a given zoom, matching the
 * Web Mercator math used here.
 */
export function projectToPixel(point: GeoPoint, frame: StaticMapFrame): { x: number; y: number } {
  const centerX = lngToWorldX(frame.center.longitude, frame.zoom);
  const centerY = latToWorldY(frame.center.latitude, frame.zoom);
  const pointX = lngToWorldX(point.longitude, frame.zoom);
  const pointY = latToWorldY(point.latitude, frame.zoom);

  return {
    x: frame.width / 2 + (pointX - centerX),
    y: frame.height / 2 + (pointY - centerY),
  };
}
