import { describe, expect, it } from "vitest";
import {
  isWestward,
  orientationBehaviorForMode,
  resolveIconVisual,
} from "@/features/icons/orientation";

describe("orientationBehaviorForMode", () => {
  it("rotates for plane", () => {
    expect(orientationBehaviorForMode("plane")).toBe("rotate");
  });

  it("alternates steps for walk", () => {
    expect(orientationBehaviorForMode("walk")).toBe("alternate-steps");
  });

  it("only flips horizontally for bus and motorcycle", () => {
    expect(orientationBehaviorForMode("bus")).toBe("flip-horizontal");
    expect(orientationBehaviorForMode("motorcycle")).toBe("flip-horizontal");
  });

  it("never rotates or flips for ship, train, taxi", () => {
    expect(orientationBehaviorForMode("ship")).toBe("fixed");
    expect(orientationBehaviorForMode("train")).toBe("fixed");
    expect(orientationBehaviorForMode("taxi")).toBe("fixed");
  });
});

describe("isWestward", () => {
  it("is false for due north, east, and exactly the boundary angles", () => {
    expect(isWestward(0)).toBe(false);
    expect(isWestward(90)).toBe(false);
    expect(isWestward(270)).toBe(false);
  });

  it("is true for due west and southwest-ish bearings", () => {
    expect(isWestward(180)).toBe(true);
    expect(isWestward(200)).toBe(true);
  });
});

describe("resolveIconVisual", () => {
  const icon = {
    mode: "plane" as const,
    assetUrl: "/icons/plane.svg",
    assetUrlAlt: undefined,
  };

  it("rotates plane to bearing", () => {
    expect(resolveIconVisual(icon, 45, false)).toEqual({
      assetUrl: "/icons/plane.svg",
      transform: "rotate(45deg)",
    });
  });

  it("flips bus/motorcycle only when westward", () => {
    const busIcon = { mode: "bus" as const, assetUrl: "/icons/bus.svg", assetUrlAlt: undefined };
    expect(resolveIconVisual(busIcon, 90, false).transform).toBe("");
    expect(resolveIconVisual(busIcon, 180, false).transform).toBe("scaleX(-1)");
  });

  it("never transforms ship/train/taxi regardless of bearing", () => {
    const shipIcon = { mode: "ship" as const, assetUrl: "/icons/ship.svg", assetUrlAlt: undefined };
    expect(resolveIconVisual(shipIcon, 270, false).transform).toBe("");
  });

  it("alternates footprint sprite by phase, ignoring bearing", () => {
    const walkIcon = {
      mode: "walk" as const,
      assetUrl: "/icons/footprints-left.svg",
      assetUrlAlt: "/icons/footprints-right.svg",
    };
    expect(resolveIconVisual(walkIcon, 45, false).assetUrl).toBe("/icons/footprints-left.svg");
    expect(resolveIconVisual(walkIcon, 45, true).assetUrl).toBe("/icons/footprints-right.svg");
  });
});
