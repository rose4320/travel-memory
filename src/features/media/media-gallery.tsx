"use client";

import { ChevronLeft, ChevronRight, Play, Trash2, Upload, X } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { deleteMedia, moveMedia, subscribeMedia, uploadMedia } from "@/features/media/api";
import type { TripMedia } from "@/features/trips/types";

export type MediaGalleryProps = {
  uid: string;
  tripId: string;
  stopId: string;
  stopTitle: string;
};

export function MediaGallery({ uid, tripId, stopId, stopTitle }: MediaGalleryProps) {
  const [media, setMedia] = useState<TripMedia[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => subscribeMedia(tripId, stopId, setMedia), [tripId, stopId]);

  // Clamp defensively (e.g. another client deletes the last item while a
  // lightbox is open) without writing state back from an effect.
  const clampedIndex =
    selectedIndex !== null && media.length > 0
      ? Math.min(selectedIndex, media.length - 1)
      : null;

  useEffect(() => {
    if (clampedIndex === null) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSelectedIndex(null);
      if (event.key === "ArrowRight") {
        setSelectedIndex((current) =>
          current === null ? current : (current + 1) % media.length,
        );
      }
      if (event.key === "ArrowLeft") {
        setSelectedIndex((current) =>
          current === null ? current : (current - 1 + media.length) % media.length,
        );
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [clampedIndex, media.length]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setIsUploading(true);
    try {
      await uploadMedia(uid, tripId, stopId, file);
    } finally {
      setIsUploading(false);
    }
  }

  async function handleDelete(item: TripMedia) {
    if (!window.confirm("この写真・動画を削除しますか?")) return;
    if (clampedIndex !== null && media[clampedIndex]?.id === item.id) setSelectedIndex(null);
    await deleteMedia(tripId, item);
  }

  async function handleMove(mediaId: string, direction: "back" | "forward") {
    await moveMedia(tripId, media, mediaId, direction);
  }

  const selected = clampedIndex !== null ? media[clampedIndex] : null;

  return (
    <div className="panel">
      <div className="panel-title">
        <Upload className="size-4 text-[#3e8f91]" />
        思い出を追加
      </div>
      <p className="mt-1 text-xs text-slate-500">{stopTitle} に写真・動画を登録します。</p>
      <label className="upload-zone mt-4 cursor-pointer">
        <Upload className="size-5" />
        <span>{isUploading ? "アップロード中..." : "写真・動画をアップロード"}</span>
        <small>到着地に追加</small>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
          className="hidden"
          onChange={handleFileChange}
          disabled={isUploading}
        />
      </label>
      {media.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {media.map((item, index) => (
            <div
              key={item.id}
              className="group relative aspect-square overflow-hidden rounded-xl border border-white/70 bg-white/60"
            >
              <button
                type="button"
                onClick={() => setSelectedIndex(index)}
                aria-label={item.caption ?? stopTitle}
                className="absolute inset-0"
              >
                {item.kind === "photo" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- user-uploaded Storage URLs, not build-time assets
                  <img
                    src={item.url}
                    alt={item.caption ?? stopTitle}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <>
                    <video
                      src={item.url}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      muted
                      playsInline
                    />
                    <span className="absolute inset-0 grid place-items-center bg-black/10 transition-colors group-hover:bg-black/25">
                      <Play className="size-6 fill-white text-white drop-shadow" />
                    </span>
                  </>
                )}
              </button>

              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <div className="pointer-events-auto flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="ひとつ前に並べ替え"
                    disabled={index === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleMove(item.id, "back");
                    }}
                    className="grid size-6 place-items-center rounded-full bg-black/50 text-white disabled:opacity-30"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="削除"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleDelete(item);
                    }}
                    className="grid size-6 place-items-center rounded-full bg-black/50 text-white hover:bg-red-500/80"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="ひとつ後ろに並べ替え"
                    disabled={index === media.length - 1}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleMove(item.id, "forward");
                    }}
                    className="grid size-6 place-items-center rounded-full bg-black/50 text-white disabled:opacity-30"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSelectedIndex(null)}
        >
          <div className="absolute right-4 top-4 flex items-center gap-2">
            <button
              type="button"
              aria-label="削除"
              onClick={(event) => {
                event.stopPropagation();
                void handleDelete(selected);
              }}
              className="grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-red-500/60"
            >
              <Trash2 className="size-4" />
            </button>
            <button
              type="button"
              aria-label="閉じる"
              onClick={() => setSelectedIndex(null)}
              className="grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="size-5" />
            </button>
          </div>

          {media.length > 1 && (
            <>
              <button
                type="button"
                aria-label="前へ"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedIndex((current) =>
                    current === null ? current : (current - 1 + media.length) % media.length,
                  );
                }}
                className="absolute left-4 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronLeft className="size-6" />
              </button>
              <button
                type="button"
                aria-label="次へ"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedIndex((current) =>
                    current === null ? current : (current + 1) % media.length,
                  );
                }}
                className="absolute right-4 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronRight className="size-6" />
              </button>
            </>
          )}

          <div className="max-h-full max-w-full" onClick={(event) => event.stopPropagation()}>
            {selected.kind === "photo" ? (
              // eslint-disable-next-line @next/next/no-img-element -- user-uploaded Storage URLs, not build-time assets
              <img
                src={selected.url}
                alt={selected.caption ?? stopTitle}
                className="max-h-[85vh] max-w-[90vw] rounded-2xl object-contain"
              />
            ) : (
              <video
                src={selected.url}
                controls
                autoPlay
                playsInline
                className="max-h-[85vh] max-w-[90vw] rounded-2xl object-contain"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
