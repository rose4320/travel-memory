import { describe, expect, it } from "vitest";
import { exportPresets } from "@/features/video/export-settings";

describe("exportPresets", () => {
  it("keeps the mobile preset vertical", () => {
    expect(exportPresets["mobile-vertical"]).toMatchObject({
      width: 1080,
      height: 1920,
      fps: 30,
    });
  });

  it("keeps the desktop preset landscape", () => {
    expect(exportPresets["desktop-landscape"].width).toBeGreaterThan(
      exportPresets["desktop-landscape"].height,
    );
  });
});
