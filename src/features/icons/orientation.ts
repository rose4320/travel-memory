import type { TransportMode } from "@/features/trips/types";
import type { TravelIcon } from "@/features/icons/catalog";

export type IconOrientationBehavior =
  | "rotate"
  | "alternate-steps"
  | "flip-horizontal"
  | "fixed";

/**
 * How an icon should be oriented as it moves along a route, per transport
 * mode. Plane rotates continuously to match bearing; walking alternates
 * between distinct left/right footprint sprites; ship/train/taxi never
 * rotate or flip; bus/motorcycle only mirror horizontally by east/west
 * travel direction.
 */
export function orientationBehaviorForMode(mode: TransportMode): IconOrientationBehavior {
  switch (mode) {
    case "plane":
      return "rotate";
    case "walk":
      return "alternate-steps";
    case "bus":
    case "motorcycle":
      return "flip-horizontal";
    case "ship":
    case "train":
    case "taxi":
      return "fixed";
    default: {
      const exhaustiveCheck: never = mode;
      throw new Error(`Unhandled transport mode: ${String(exhaustiveCheck)}`);
    }
  }
}

/** True when a bearing (0-360, 0 = north) points more west than east. */
export function isWestward(bearingDeg: number): boolean {
  return bearingDeg > 90 && bearingDeg < 270;
}

export type IconVisual = {
  assetUrl: string;
  /** CSS transform string, e.g. "rotate(30deg)" or "scaleX(-1)"; "" for none. */
  transform: string;
};

/**
 * Resolves which sprite and CSS transform to use for an icon at a given
 * bearing/step-phase, per its mode's orientation behavior. Shared by the
 * live map preview (trip-map.tsx) and the Remotion video export composition
 * so both render identically.
 */
export function resolveIconVisual(
  icon: Pick<TravelIcon, "mode" | "assetUrl" | "assetUrlAlt">,
  bearingDeg: number,
  alternatePhase: boolean,
): IconVisual {
  const behavior = orientationBehaviorForMode(icon.mode);
  switch (behavior) {
    case "rotate":
      return { assetUrl: icon.assetUrl, transform: `rotate(${bearingDeg}deg)` };
    case "flip-horizontal":
      return { assetUrl: icon.assetUrl, transform: isWestward(bearingDeg) ? "scaleX(-1)" : "" };
    case "alternate-steps":
      return {
        assetUrl: alternatePhase ? (icon.assetUrlAlt ?? icon.assetUrl) : icon.assetUrl,
        transform: "",
      };
    case "fixed":
      return { assetUrl: icon.assetUrl, transform: "" };
  }
}
