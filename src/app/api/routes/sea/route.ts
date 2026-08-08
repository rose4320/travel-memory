import { NextResponse } from "next/server";
import { z } from "zod";
import { computeSeaRoute } from "@/features/trips/sea-route";
import { geoPointSchema } from "@/features/trips/types";

const requestSchema = z.object({
  from: geoPointSchema,
  to: geoPointSchema,
});

/** Computes a maritime route between two coastal points. Kept server-side so
 * the ~3.6MB marine network dataset used by searoute-js never ships to the
 * client bundle. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const routeGeoJson = computeSeaRoute(parsed.data.from, parsed.data.to);
  return NextResponse.json({ routeGeoJson });
}
