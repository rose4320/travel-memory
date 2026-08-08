declare module "searoute-js" {
  import type { Feature, LineString, Point } from "geojson";

  export default function searoute(
    origin: Feature<Point>,
    destination: Feature<Point>,
    units?: "nm" | "degrees" | "radians" | "miles" | "kilometers",
  ): Feature<LineString> | null;
}
