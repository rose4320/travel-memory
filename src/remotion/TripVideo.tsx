import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { interpolateAlongRoute } from "@/features/trips/geo";
import { resolveIconVisual } from "@/features/icons/orientation";
import { projectToPixel, type StaticMapFrame } from "@/features/video/map-projection";
import type { TransportMode } from "@/features/trips/types";

/**
 * Built-in icons store paths relative to the app's public/ folder (e.g.
 * "/icons/plane.svg"), which must go through Remotion's staticFile() to
 * resolve against the bundle's actual serving location. Custom icons and
 * Storage-hosted photos already have absolute URLs and are used as-is.
 */
function resolveAssetUrl(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  return staticFile(url.replace(/^\//, ""));
}

export type TripVideoStop = {
  id: string;
  title: string;
  photoUrls: string[];
};

export type TripVideoSegment = {
  id: string;
  coordinates: Array<[number, number]>;
  transportMode: TransportMode;
  iconAssetUrl: string;
  iconAssetUrlAlt?: string;
};

export type TripVideoProps = {
  title: string;
  /** Ordered by visit order. */
  stops: TripVideoStop[];
  /** segments[i] connects stops[i] -> stops[i+1]; length is stops.length - 1. */
  segments: TripVideoSegment[];
  staticMapUrl: string;
  mapFrame: StaticMapFrame;
  width: number;
  height: number;
  fps: number;
};

const SEGMENT_DURATION_SEC = 3;
const PHOTO_DURATION_SEC = 2;
const STEP_PHASE_SEC = 0.4;
const CROSSFADE_FRAMES = 10;

type TimelineItem =
  | { type: "stop"; stop: TripVideoStop; frames: number }
  | { type: "segment"; segment: TripVideoSegment; frames: number };

export function buildTimeline(
  stops: TripVideoStop[],
  segments: TripVideoSegment[],
  fps: number,
): TimelineItem[] {
  const items: TimelineItem[] = [];
  stops.forEach((stop, index) => {
    if (stop.photoUrls.length > 0) {
      items.push({
        type: "stop",
        stop,
        frames: Math.round(stop.photoUrls.length * PHOTO_DURATION_SEC * fps),
      });
    }
    const segment = segments[index];
    if (segment) {
      items.push({ type: "segment", segment, frames: Math.round(SEGMENT_DURATION_SEC * fps) });
    }
  });
  return items;
}

export function totalDurationInFrames(
  stops: TripVideoStop[],
  segments: TripVideoSegment[],
  fps: number,
): number {
  return buildTimeline(stops, segments, fps).reduce((sum, item) => sum + item.frames, 0) || fps;
}

function StopPhotos({ stop, fps }: { stop: TripVideoStop; fps: number }) {
  const framesPerPhoto = Math.max(1, Math.round(PHOTO_DURATION_SEC * fps));
  return (
    <AbsoluteFill style={{ backgroundColor: "#0f172a" }}>
      {stop.photoUrls.map((url, index) => (
        <Sequence key={url} from={index * framesPerPhoto} durationInFrames={framesPerPhoto} layout="none">
          <PhotoFrame url={url} durationInFrames={framesPerPhoto} title={stop.title} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

function PhotoFrame({
  url,
  durationInFrames,
  title,
}: {
  url: string;
  durationInFrames: number;
  title: string;
}) {
  const frame = useCurrentFrame();
  const opacity = interpolate(
    frame,
    [0, CROSSFADE_FRAMES, durationInFrames - CROSSFADE_FRAMES, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return (
    <AbsoluteFill style={{ opacity, justifyContent: "center", alignItems: "center" }}>
      <Img src={url} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
      <div
        style={{
          position: "absolute",
          bottom: 24,
          left: 24,
          right: 24,
          color: "white",
          fontSize: 28,
          fontWeight: 700,
          textShadow: "0 2px 8px rgba(0,0,0,0.6)",
        }}
      >
        {title}
      </div>
    </AbsoluteFill>
  );
}

function SegmentAnimation({
  segment,
  frames,
  mapFrame,
  fps,
}: {
  segment: TripVideoSegment;
  frames: number;
  mapFrame: StaticMapFrame;
  fps: number;
}) {
  const frame = useCurrentFrame();
  const t = frames <= 1 ? 1 : frame / (frames - 1);
  const { position, bearingDeg } = interpolateAlongRoute(segment.coordinates, t);
  const pixel = projectToPixel(position, mapFrame);
  const visual = resolveIconVisual(
    {
      mode: segment.transportMode,
      assetUrl: segment.iconAssetUrl,
      assetUrlAlt: segment.iconAssetUrlAlt,
    },
    bearingDeg,
    Math.floor(frame / (STEP_PHASE_SEC * fps)) % 2 === 1,
  );

  return (
    <div
      style={{
        position: "absolute",
        left: pixel.x - 16,
        top: pixel.y - 16,
        width: 32,
        height: 32,
      }}
    >
      <Img
        src={resolveAssetUrl(visual.assetUrl)}
        style={{ width: "100%", height: "100%", transform: visual.transform }}
      />
    </div>
  );
}

export function TripVideo({ stops, segments, staticMapUrl, mapFrame, fps }: TripVideoProps) {
  const timeline = buildTimeline(stops, segments, fps);
  const timelineWithOffsets = timeline.reduce<Array<{ item: TimelineItem; from: number }>>(
    (acc, item) => {
      const from = acc.length > 0 ? acc[acc.length - 1].from + acc[acc.length - 1].item.frames : 0;
      acc.push({ item, from });
      return acc;
    },
    [],
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "white" }}>
      <AbsoluteFill>
        <Img src={staticMapUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      {timelineWithOffsets.map(({ item, from }, index) => {
        if (item.type === "stop") {
          return (
            <Sequence key={`stop-${item.stop.id}-${index}`} from={from} durationInFrames={item.frames}>
              <StopPhotos stop={item.stop} fps={fps} />
            </Sequence>
          );
        }
        return (
          <Sequence key={`segment-${item.segment.id}`} from={from} durationInFrames={item.frames}>
            <SegmentAnimation segment={item.segment} frames={item.frames} mapFrame={mapFrame} fps={fps} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
