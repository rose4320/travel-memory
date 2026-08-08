"use client";

import { MapPinned, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAnonymousAuth } from "@/lib/firebase/use-anonymous-auth";
import { createTrip, listTripsByOwner } from "@/features/trips/api";
import type { Trip } from "@/features/trips/types";

export default function Home() {
  const router = useRouter();
  const { uid, isLoading: authLoading } = useAnonymousAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (!uid) return;
    listTripsByOwner(uid)
      .then(setTrips)
      .finally(() => setIsLoadingTrips(false));
  }, [uid]);

  async function handleCreateTrip() {
    if (!uid || isCreating) return;
    setIsCreating(true);
    try {
      const tripId = await createTrip(uid, "新しい旅のストーリー");
      router.push(`/trips/${tripId}`);
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <header className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-[#ff785a] text-white shadow-lg shadow-orange-200">
          <MapPinned aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ff785a]">
            Travel Memory
          </p>
          <h1 className="text-xl font-semibold text-slate-900">旅の記録一覧</h1>
        </div>
      </header>

      <button
        className="primary-button self-start"
        onClick={handleCreateTrip}
        disabled={authLoading || isCreating}
      >
        <Plus className="size-4" />
        {isCreating ? "作成中..." : "新しい旅を作成"}
      </button>

      <section className="flex flex-col gap-3">
        {isLoadingTrips ? (
          <p className="text-sm text-slate-500">読み込み中...</p>
        ) : trips.length === 0 ? (
          <p className="panel text-sm text-slate-500">
            まだ旅が作成されていません。「新しい旅を作成」から始めましょう。
          </p>
        ) : (
          trips.map((trip) => (
            <Link
              key={trip.id}
              href={`/trips/${trip.id}`}
              className="panel flex items-center justify-between transition hover:-translate-y-0.5"
            >
              <div>
                <p className="font-semibold text-slate-900">{trip.title || "無題の旅"}</p>
                <p className="text-xs text-slate-500">
                  更新日 {new Date(trip.updatedAt).toLocaleDateString("ja-JP")}
                </p>
              </div>
            </Link>
          ))
        )}
      </section>
    </main>
  );
}
