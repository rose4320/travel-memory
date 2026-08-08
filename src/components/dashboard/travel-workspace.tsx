"use client";

import {
  Bus,
  Bike,
  CarTaxiFront,
  Download,
  Film,
  Footprints,
  MapPinned,
  Pause,
  Plane,
  Play,
  Plus,
  Save,
  Ship,
  Sparkles,
  TrainFront,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/firebase/use-auth";
import { listActiveIcons, uploadCustomIcon } from "@/features/icons/api";
import { orientationBehaviorForMode } from "@/features/icons/orientation";
import type { TravelIcon } from "@/features/icons/catalog";
import { TripMap } from "@/features/map/trip-map";
import { geocodePlace } from "@/features/map/geocode";
import { MediaGallery } from "@/features/media/media-gallery";
import {
  addStop,
  deleteSegment,
  deleteStop,
  subscribeSegments,
  subscribeStops,
  subscribeTrip,
  updateStop,
  updateTrip,
  upsertSegment,
} from "@/features/trips/api";
import { subscribeExports, startExport } from "@/features/video/api";
import type { ExportPreset } from "@/features/video/export-settings";
import type {
  Trip,
  TripSegment,
  TripStop,
  TransportMode,
  ExportFormat,
  TripExport,
} from "@/features/trips/types";

const exportPresetOptions: Array<{ id: ExportPreset; label: string }> = [
  { id: "mobile-vertical", label: "モバイル(縦・高画質)" },
  { id: "mobile-lite", label: "モバイル(縦・軽量)" },
  { id: "desktop-landscape", label: "デスクトップ(横・高画質)" },
  { id: "desktop-lite", label: "デスクトップ(横・軽量)" },
];

const transportOptions: Array<{ id: TransportMode; label: string; Icon: typeof Plane }> = [
  { id: "walk", label: "徒歩", Icon: Footprints },
  { id: "plane", label: "飛行機", Icon: Plane },
  { id: "bus", label: "バス", Icon: Bus },
  { id: "train", label: "電車", Icon: TrainFront },
  { id: "motorcycle", label: "バイク", Icon: Bike },
  { id: "ship", label: "船", Icon: Ship },
  { id: "taxi", label: "タクシー", Icon: CarTaxiFront },
];

export type TravelWorkspaceProps = {
  tripId: string;
};

export function TravelWorkspace({ tripId }: TravelWorkspaceProps) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [trip, setTrip] = useState<Trip | null>(null);
  const [stops, setStops] = useState<TripStop[]>([]);
  const [segments, setSegments] = useState<TripSegment[]>([]);
  const [icons, setIcons] = useState<TravelIcon[]>([]);

  const [placeInput, setPlaceInput] = useState("");
  const [isAddingStop, setIsAddingStop] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [pendingTransportMode, setPendingTransportMode] = useState<TransportMode | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isUpdatingTransport, setIsUpdatingTransport] = useState(false);
  const [iconCountDraft, setIconCountDraft] = useState<number | null>(null);
  const [isAddingIcon, setIsAddingIcon] = useState(false);
  const [customIconMode, setCustomIconMode] = useState<TransportMode>("plane");
  const [customIconFile, setCustomIconFile] = useState<File | null>(null);
  const [customIconAltFile, setCustomIconAltFile] = useState<File | null>(null);
  const [iconUploadError, setIconUploadError] = useState<string | null>(null);
  const customIconNeedsAlt = orientationBehaviorForMode(customIconMode) === "alternate-steps";

  const [exports, setExports] = useState<TripExport[]>([]);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("gif");
  const [exportPreset, setExportPreset] = useState<ExportPreset>("mobile-lite");
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => subscribeTrip(tripId, setTrip), [tripId]);
  useEffect(() => subscribeStops(tripId, setStops), [tripId]);
  useEffect(() => subscribeSegments(tripId, setSegments), [tripId]);
  useEffect(() => subscribeExports(tripId, setExports), [tripId]);

  useEffect(() => {
    listActiveIcons(uid ?? undefined)
      .then(setIcons)
      .catch(() => setIcons([]));
  }, [uid]);

  const iconByMode = useMemo(() => {
    const map = new Map<TransportMode, TravelIcon>();
    // Prefer the signed-in user's own custom icon over the built-in for the same mode.
    for (const icon of icons) {
      if (icon.builtIn) map.set(icon.mode, icon);
    }
    for (const icon of icons) {
      if (!icon.builtIn && icon.ownerId === uid) map.set(icon.mode, icon);
    }
    return map;
  }, [icons, uid]);

  /** Segments in stop-visit order, e.g. [{segment: 1→2}, {segment: 2→3}]. */
  const orderedSegments = useMemo(() => {
    const result: Array<{ segment: TripSegment; fromStop: TripStop; toStop: TripStop }> = [];
    for (let i = 0; i < stops.length - 1; i += 1) {
      const fromStop = stops[i];
      const toStop = stops[i + 1];
      const segment = segments.find(
        (candidate) => candidate.fromStopId === fromStop.id && candidate.toStopId === toStop.id,
      );
      if (segment) result.push({ segment, fromStop, toStop });
    }
    return result;
  }, [stops, segments]);

  // Defaults to the most recently added segment when nothing is explicitly selected.
  const activeSegment =
    orderedSegments.find(({ segment }) => segment.id === selectedSegmentId)?.segment ??
    orderedSegments[orderedSegments.length - 1]?.segment ??
    null;

  const selectedStop =
    stops.find((stop) => stop.id === selectedStopId) ?? stops[stops.length - 1] ?? null;

  async function handleAddStop(event: FormEvent) {
    event.preventDefault();
    if (!placeInput.trim() || isAddingStop) return;

    setIsAddingStop(true);
    setStopError(null);
    try {
      const result = await geocodePlace(placeInput);
      if (!result) {
        setStopError("地名が見つかりませんでした。別の表記でお試しください。");
        return;
      }

      const previousLastStop = stops[stops.length - 1] ?? null;
      const newStopId = await addStop(
        tripId,
        { title: result.name, position: result.position },
        stops.length,
      );

      if (previousLastStop) {
        const defaultIcon = iconByMode.get("plane") ?? icons[0] ?? null;
        if (defaultIcon) {
          await upsertSegment(tripId, null, {
            fromStopId: previousLastStop.id,
            toStopId: newStopId,
            fromPosition: previousLastStop.position,
            toPosition: result.position,
            transportMode: defaultIcon.mode,
            iconId: defaultIcon.id,
          });
        }
      }

      setPlaceInput("");
    } catch {
      setStopError("地点の追加に失敗しました。もう一度お試しください。");
    } finally {
      setIsAddingStop(false);
    }
  }

  /** Deletes a stop, removes segments touching it, renumbers the rest, and
   * reconnects the stops that become adjacent (if the deleted stop was in
   * the middle) with a new default-icon segment. */
  async function handleDeleteStop(stopId: string) {
    const index = stops.findIndex((stop) => stop.id === stopId);
    if (index === -1) return;
    if (!window.confirm("この到着地を削除しますか?関連する区間の設定も失われます。")) return;

    const prevStop = stops[index - 1] ?? null;
    const nextStop = stops[index + 1] ?? null;
    const touchingSegments = segments.filter(
      (segment) => segment.fromStopId === stopId || segment.toStopId === stopId,
    );
    const remaining = stops.filter((stop) => stop.id !== stopId);

    await Promise.all(touchingSegments.map((segment) => deleteSegment(tripId, segment.id)));
    await deleteStop(tripId, stopId);
    await Promise.all(
      remaining.map((stop, newIndex) =>
        stop.order === newIndex ? undefined : updateStop(tripId, stop.id, { order: newIndex }),
      ),
    );

    if (prevStop && nextStop) {
      const defaultIcon = iconByMode.get("plane") ?? icons[0] ?? null;
      if (defaultIcon) {
        await upsertSegment(tripId, null, {
          fromStopId: prevStop.id,
          toStopId: nextStop.id,
          fromPosition: prevStop.position,
          toPosition: nextStop.position,
          transportMode: defaultIcon.mode,
          iconId: defaultIcon.id,
        });
      }
    }

    if (selectedStopId === stopId) setSelectedStopId(null);
    if (selectedSegmentId && touchingSegments.some((segment) => segment.id === selectedSegmentId)) {
      setSelectedSegmentId(null);
    }
  }

  async function handleSelectTransport(mode: TransportMode) {
    if (!activeSegment || isUpdatingTransport) return;
    const icon = iconByMode.get(mode);
    if (!icon) return;

    const fromStop = stops.find((stop) => stop.id === activeSegment.fromStopId);
    const toStop = stops.find((stop) => stop.id === activeSegment.toStopId);
    if (!fromStop || !toStop) return;

    // Route resolution for non-plane modes calls an external Directions API
    // before the Firestore write lands, so show the pick immediately rather
    // than leaving the grid looking unresponsive for that round-trip.
    setPendingTransportMode(mode);
    setIsUpdatingTransport(true);
    try {
      await upsertSegment(tripId, activeSegment.id, {
        fromStopId: fromStop.id,
        toStopId: toStop.id,
        fromPosition: fromStop.position,
        toPosition: toStop.position,
        transportMode: mode,
        iconId: icon.id,
        iconCount: activeSegment.iconCount,
      });
    } finally {
      setIsUpdatingTransport(false);
      setPendingTransportMode(null);
    }
  }

  async function commitIconCount(count: number) {
    if (!activeSegment) return;
    const fromStop = stops.find((stop) => stop.id === activeSegment.fromStopId);
    const toStop = stops.find((stop) => stop.id === activeSegment.toStopId);
    if (!fromStop || !toStop) return;

    setIconCountDraft(count);
    try {
      await upsertSegment(tripId, activeSegment.id, {
        fromStopId: fromStop.id,
        toStopId: toStop.id,
        fromPosition: fromStop.position,
        toPosition: toStop.position,
        transportMode: activeSegment.transportMode,
        iconId: activeSegment.iconId,
        iconCount: count,
      });
    } finally {
      setIconCountDraft(null);
    }
  }

  async function handleUploadCustomIcon(event: FormEvent) {
    event.preventDefault();
    if (!uid || !customIconFile || (customIconNeedsAlt && !customIconAltFile)) return;

    setIsAddingIcon(true);
    setIconUploadError(null);
    try {
      await uploadCustomIcon(
        uid,
        customIconMode,
        customIconFile,
        customIconNeedsAlt ? (customIconAltFile ?? undefined) : undefined,
      );
      setIcons(await listActiveIcons(uid));
      setCustomIconFile(null);
      setCustomIconAltFile(null);
    } catch (error) {
      setIconUploadError(
        `アイコンの追加に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setIsAddingIcon(false);
    }
  }

  async function handleStartExport() {
    if (isExporting || stops.length < 2) return;
    setIsExporting(true);
    setExportError(null);
    try {
      await startExport(tripId, exportFormat, exportPreset);
    } catch {
      setExportError("書き出しに失敗しました。もう一度お試しください。");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleTitleChange(nextTitle: string) {
    setTrip((current) => (current ? { ...current, title: nextTitle } : current));
    await updateTrip(tripId, { title: nextTitle });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[1500px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 rounded-[28px] border border-white/70 bg-white/80 px-5 py-4 shadow-[0_22px_70px_rgba(42,55,89,0.09)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#ff785a] text-white shadow-lg shadow-orange-200">
            <MapPinned aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ff785a]">
              Travel Memory
            </p>
            <input
              value={trip?.title ?? ""}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder="旅のタイトル"
              className="w-full min-w-[200px] border-none bg-transparent text-xl font-semibold text-slate-900 outline-none"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="secondary-button"
            onClick={() => setIsPlaying((current) => !current)}
            disabled={!activeSegment}
          >
            {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
            {isPlaying ? "一時停止" : "プレビュー"}
          </button>
          <Link href="/" className="primary-button">
            <Save className="size-4" />
            保存して戻る
          </Link>
        </div>
      </header>

      <section className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="relative min-h-[520px] overflow-hidden rounded-[32px] border border-white/80 bg-[#dcecf0] shadow-[0_30px_90px_rgba(41,74,84,0.12)]">
          <TripMap stops={stops} segments={segments} icons={icons} isPlaying={isPlaying} />

          <form
            onSubmit={handleAddStop}
            className="absolute inset-x-4 bottom-4 rounded-3xl border border-white/75 bg-white/88 p-4 shadow-xl backdrop-blur-lg sm:inset-x-6"
          >
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              区間 {String(stops.length).padStart(2, "0")}
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                value={placeInput}
                onChange={(event) => setPlaceInput(event.target.value)}
                placeholder={stops.length === 0 ? "出発地を入力(例: 東京)" : "次の到着地を入力"}
                className="flex-1 rounded-full border border-slate-200 px-4 py-2 text-sm outline-none focus:border-[#ff9d86]"
              />
              <button type="submit" className="primary-button" disabled={isAddingStop}>
                {isAddingStop ? "検索中..." : stops.length === 0 ? "出発地を設定" : "到着地を追加"}
              </button>
            </div>
            {stopError && <p className="mt-2 text-xs text-red-500">{stopError}</p>}
          </form>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="panel">
            <div className="panel-title">
              <Sparkles className="size-4 text-[#ff785a]" />
              移動アイコン
            </div>
            {orderedSegments.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {orderedSegments.map(({ segment, fromStop, toStop }, index) => (
                  <button
                    key={segment.id}
                    type="button"
                    onClick={() => {
                      setSelectedSegmentId(segment.id);
                      setPendingTransportMode(null);
                    }}
                    title={`${fromStop.title} → ${toStop.title}`}
                    className={`secondary-button !min-h-0 !px-3 !py-1 text-xs ${
                      segment.id === activeSegment?.id ? "!border-[#ff9d86] !text-[#ff6343]" : ""
                    }`}
                  >
                    {index + 1}→{index + 2}
                  </button>
                ))}
              </div>
            )}
            {icons.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                アイコンが未登録です。<code>npm run seed:icons</code> を実行してください。
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-4 gap-2">
                {transportOptions.map(({ id, label, Icon }) => {
                  const isActive = (pendingTransportMode ?? activeSegment?.transportMode) === id;
                  return (
                    <button
                      key={id}
                      aria-label={label}
                      aria-pressed={isActive}
                      onClick={() => handleSelectTransport(id)}
                      disabled={!activeSegment || !iconByMode.has(id) || isUpdatingTransport}
                      className={`icon-option ${isActive ? "icon-option-active" : ""} ${
                        isUpdatingTransport && pendingTransportMode === id ? "animate-pulse" : ""
                      }`}
                    >
                      <Icon className="size-5" />
                    </button>
                  );
                })}
              </div>
            )}
            {!activeSegment && (
              <p className="mt-3 text-xs text-slate-500">
                到着地を2つ以上追加すると、区間の移動アイコンを選べます。
              </p>
            )}
            {activeSegment && (
              <label className="mt-4 block text-xs font-semibold text-slate-500">
                アイコンの間隔(表示数): {iconCountDraft ?? activeSegment.iconCount}
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={iconCountDraft ?? activeSegment.iconCount}
                  onChange={(event) => setIconCountDraft(Number(event.target.value))}
                  onPointerUp={(event) =>
                    commitIconCount(Number((event.target as HTMLInputElement).value))
                  }
                  onBlur={(event) => commitIconCount(Number(event.target.value))}
                  className="mt-2 w-full accent-[#ff785a]"
                />
              </label>
            )}

            <form
              onSubmit={handleUploadCustomIcon}
              className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4"
            >
              <select
                value={customIconMode}
                onChange={(event) => {
                  setCustomIconMode(event.target.value as TransportMode);
                  setCustomIconFile(null);
                  setCustomIconAltFile(null);
                }}
                className="w-full rounded-full border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-[#ff9d86]"
              >
                {transportOptions.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="file"
                  accept="image/svg+xml,image/png,image/jpeg,image/webp"
                  onChange={(event) => setCustomIconFile(event.target.files?.[0] ?? null)}
                  disabled={isAddingIcon || !uid}
                  className="max-w-full flex-1 text-xs"
                />
                {customIconNeedsAlt && (
                  <input
                    type="file"
                    accept="image/svg+xml,image/png,image/jpeg,image/webp"
                    onChange={(event) => setCustomIconAltFile(event.target.files?.[0] ?? null)}
                    disabled={isAddingIcon || !uid}
                    className="max-w-full flex-1 text-xs"
                  />
                )}
              </div>
              {customIconNeedsAlt && (
                <p className="text-[11px] font-semibold text-[#ff785a]">
                  この移動手段は交互に切り替わる2枚のアイコンが必要です(例: 左足・右足)。1枚目・2枚目の両方を選ぶまで下のボタンは押せません。
                </p>
              )}
              <button
                type="submit"
                className="secondary-button !min-h-0 !px-3 !py-1.5 text-xs"
                disabled={
                  isAddingIcon || !uid || !customIconFile || (customIconNeedsAlt && !customIconAltFile)
                }
              >
                <Plus className="size-3.5" />
                {isAddingIcon ? "追加中..." : "カスタムアイコンを追加"}
              </button>
            </form>
            {iconUploadError && <p className="mt-2 text-xs text-red-500">{iconUploadError}</p>}
          </div>

          {selectedStop && uid && (
            <>
              {stops.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {stops.map((stop, index) => (
                    <div key={stop.id} className="flex items-center gap-1">
                      <button
                        onClick={() => setSelectedStopId(stop.id)}
                        className={`secondary-button !min-h-0 !px-3 !py-1 text-xs ${
                          stop.id === selectedStop?.id ? "!border-[#ff9d86] !text-[#ff6343]" : ""
                        }`}
                      >
                        {index + 1}. {stop.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`${stop.title}を削除`}
                        onClick={() => handleDeleteStop(stop.id)}
                        className="grid size-6 place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-500"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <MediaGallery
                uid={uid}
                tripId={tripId}
                stopId={selectedStop.id}
                stopTitle={selectedStop.title}
              />
            </>
          )}

          <div className="panel">
            <div className="panel-title">
              <Film className="size-4 text-[#ff785a]" />
              動画として書き出す
            </div>
            {stops.length < 2 ? (
              <p className="mt-3 text-xs text-slate-500">
                到着地を2つ以上追加すると書き出せます。
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["gif", "mp4"] as const).map((format) => (
                    <button
                      key={format}
                      type="button"
                      onClick={() => setExportFormat(format)}
                      className={`secondary-button !min-h-0 !px-3 !py-1.5 text-xs ${
                        exportFormat === format ? "!border-[#ff9d86] !text-[#ff6343]" : ""
                      }`}
                    >
                      {format.toUpperCase()}
                    </button>
                  ))}
                  <select
                    value={exportPreset}
                    onChange={(event) => setExportPreset(event.target.value as ExportPreset)}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-[#ff9d86]"
                  >
                    {exportPresetOptions.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  className="primary-button mt-3 w-full"
                  onClick={handleStartExport}
                  disabled={isExporting}
                >
                  {isExporting ? "書き出し中..." : "書き出す"}
                </button>
                {exportError && <p className="mt-2 text-xs text-red-500">{exportError}</p>}
              </>
            )}

            {exports.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
                {exports.map((item) => (
                  <li key={item.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {item.format.toUpperCase()} ・{" "}
                      {item.status === "running"
                        ? "レンダリング中..."
                        : item.status === "completed"
                          ? "完了"
                          : item.status === "failed"
                            ? `失敗${item.error ? `: ${item.error}` : ""}`
                            : "待機中"}
                    </span>
                    {item.status === "completed" && item.downloadUrl && (
                      <a
                        href={item.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#ff6343]"
                      >
                        <Download className="size-3.5" />
                        ダウンロード
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </section>
    </main>
  );
}
