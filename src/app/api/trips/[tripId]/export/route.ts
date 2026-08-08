import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import { renderTripVideo } from "@/features/video/render";
import { exportInputSchema } from "@/features/trips/types";

export const maxDuration = 300;

const bodySchema = exportInputSchema;

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const authHeader = request.headers.get("authorization");
  const idToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!idToken) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const { db } = getFirebaseAdmin();
  let uid: string;
  try {
    uid = (await verifyFirebaseIdToken(idToken, process.env.FIREBASE_ADMIN_PROJECT_ID ?? "")).uid;
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const tripRef = db.collection("trips").doc(tripId);
  const tripSnap = await tripRef.get();
  if (!tripSnap.exists || tripSnap.data()?.ownerId !== uid) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const exportRef = tripRef.collection("exports").doc();
  const now = new Date().toISOString();
  await exportRef.set({
    format: parsed.data.format,
    preset: parsed.data.preset,
    status: "running",
    createdAt: now,
    updatedAt: now,
  });

  try {
    const { downloadUrl } = await renderTripVideo(
      tripId,
      uid,
      exportRef.id,
      parsed.data.format,
      parsed.data.preset,
    );
    await exportRef.update({
      status: "completed",
      downloadUrl,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ exportId: exportRef.id, status: "completed", downloadUrl });
  } catch (error) {
    await exportRef.update({
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ exportId: exportRef.id, status: "failed" }, { status: 500 });
  }
}
