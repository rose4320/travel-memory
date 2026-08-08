import { z } from "zod";
import { exportPresetSchema, type ExportStatus } from "@/features/video/export-settings";

export type TransportMode =
  | "walk"
  | "plane"
  | "bus"
  | "train"
  | "motorcycle"
  | "ship"
  | "taxi";

export const transportModeSchema = z.enum([
  "walk",
  "plane",
  "bus",
  "train",
  "motorcycle",
  "ship",
  "taxi",
]);

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export const geoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type TripVisibility = "private" | "unlisted" | "public";

export const tripVisibilitySchema = z.enum(["private", "unlisted", "public"]);

/** trips/{tripId} document. Stops, segments, and media live in subcollections. */
export type Trip = {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  visibility: TripVisibility;
  createdAt: string;
  updatedAt: string;
};

export const tripInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  visibility: tripVisibilitySchema.default("private"),
});

/** trips/{tripId}/stops/{stopId} document. */
export type TripStop = {
  id: string;
  title: string;
  position: GeoPoint;
  order: number;
  arrivedAt?: string;
};

export const stopInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  position: geoPointSchema,
  arrivedAt: z.string().optional(),
});

export const routeGeoJsonSchema = z.object({
  type: z.literal("LineString"),
  coordinates: z
    .array(z.tuple([z.number(), z.number()]))
    .min(2),
});

export type RouteGeoJson = z.infer<typeof routeGeoJsonSchema>;

/** trips/{tripId}/segments/{segmentId} document. Connects two ordered stops. */
export type TripSegment = {
  id: string;
  fromStopId: string;
  toStopId: string;
  transportMode: TransportMode;
  iconId: string;
  iconColor?: string;
  iconScale?: number;
  /** Number of icon copies stamped evenly along the route (1-12, default 1). */
  iconCount: number;
  routeGeoJson?: RouteGeoJson;
};

export const segmentInputSchema = z.object({
  fromStopId: z.string().min(1),
  toStopId: z.string().min(1),
  transportMode: transportModeSchema,
  iconId: z.string().min(1),
  iconColor: z.string().optional(),
  iconScale: z.number().positive().optional(),
  iconCount: z.number().int().min(1).max(12).default(1),
});

export type MediaKind = "photo" | "video";

export const mediaKindSchema = z.enum(["photo", "video"]);

/** trips/{tripId}/media/{mediaId} document. */
export type TripMedia = {
  id: string;
  stopId: string;
  kind: MediaKind;
  storagePath: string;
  url: string;
  contentType: string;
  size: number;
  caption?: string;
  /** Manual display order within the stop (0-based); reorderable independent of upload time. */
  order: number;
  createdAt: string;
};

export const mediaInputSchema = z.object({
  stopId: z.string().min(1),
  kind: mediaKindSchema,
  storagePath: z.string().min(1),
  url: z.string().url(),
  contentType: z.string().min(1),
  size: z.number().nonnegative(),
  caption: z.string().trim().max(500).optional(),
  order: z.number().int().min(0),
});

export type ExportFormat = "mp4" | "gif";

export const exportFormatSchema = z.enum(["mp4", "gif"]);

/** trips/{tripId}/exports/{exportId} document. */
export type TripExport = {
  id: string;
  format: ExportFormat;
  preset: z.infer<typeof exportPresetSchema>;
  status: ExportStatus;
  downloadUrl?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
};

export const exportInputSchema = z.object({
  format: exportFormatSchema,
  preset: exportPresetSchema,
});
