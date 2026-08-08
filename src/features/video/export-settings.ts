import { z } from "zod";

export const exportPresetSchema = z.enum([
  "mobile-vertical",
  "desktop-landscape",
  "mobile-lite",
  "desktop-lite",
]);

export type ExportPreset = z.infer<typeof exportPresetSchema>;

export const exportPresets = {
  "mobile-vertical": { width: 1080, height: 1920, fps: 30 },
  "desktop-landscape": { width: 1920, height: 1080, fps: 30 },
  "mobile-lite": { width: 720, height: 1280, fps: 30 },
  "desktop-lite": { width: 1280, height: 720, fps: 30 },
} satisfies Record<ExportPreset, { width: number; height: number; fps: number }>;

export type ExportStatus = "queued" | "running" | "completed" | "failed";
