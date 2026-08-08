"use client";

import { LogOut, MapPinned, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth, signInWithGoogle, signOutUser } from "@/lib/firebase/use-auth";
import { createTrip, listTripsByOwner } from "@/features/trips/api";
import type { Trip } from "@/features/trips/types";

export default function Home() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const uid = user?.uid ?? null;
  const [trips, setTrips] = useState<Trip[]>([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    listTripsByOwner(uid)
      .then(setTrips)
      .finally(() => setIsLoadingTrips(false));
  }, [uid]);

  const visibleTrips = uid ? trips : [];

  async function handleSignIn() {
    setIsSigningIn(true);
    setSignInError(null);
    try {
      await signInWithGoogle();
    } catch {
      setSignInError("ログインに失敗しました。もう一度お試しください。");
    } finally {
      setIsSigningIn(false);
    }
  }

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
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#ff785a] text-white shadow-lg shadow-orange-200">
            <MapPinned aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ff785a]">
              Travel Memory
            </p>
            <h1 className="text-xl font-semibold text-slate-900">旅の記録一覧</h1>
          </div>
        </div>
        {user && (
          <button
            type="button"
            onClick={() => signOutUser()}
            className="secondary-button !min-h-0 gap-1.5 !px-3 !py-1.5 text-xs"
          >
            <LogOut className="size-3.5" />
            ログアウト
          </button>
        )}
      </header>

      {authLoading ? (
        <p className="text-sm text-slate-500">読み込み中...</p>
      ) : !user ? (
        <section className="panel flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-sm text-slate-600">
            Googleアカウントでログインすると、旅の記録を保存・編集できます。
          </p>
          <button
            type="button"
            className="primary-button"
            onClick={handleSignIn}
            disabled={isSigningIn}
          >
            {isSigningIn ? "ログイン中..." : "Googleでログイン"}
          </button>
          {signInError && <p className="text-xs text-red-500">{signInError}</p>}
        </section>
      ) : (
        <>
          <button
            className="primary-button self-start"
            onClick={handleCreateTrip}
            disabled={isCreating}
          >
            <Plus className="size-4" />
            {isCreating ? "作成中..." : "新しい旅を作成"}
          </button>

          <section className="flex flex-col gap-3">
            {isLoadingTrips ? (
              <p className="text-sm text-slate-500">読み込み中...</p>
            ) : visibleTrips.length === 0 ? (
              <p className="panel text-sm text-slate-500">
                まだ旅が作成されていません。「新しい旅を作成」から始めましょう。
              </p>
            ) : (
              visibleTrips.map((trip) => (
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
        </>
      )}
    </main>
  );
}
