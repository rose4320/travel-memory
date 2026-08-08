import type { TransportMode } from "@/features/trips/types";

export type TravelIcon = {
  id: string;
  name: string;
  mode: TransportMode;
  assetUrl: string;
  /** Alternate sprite (e.g. the other footprint) for "alternate-steps" orientation. */
  assetUrlAlt?: string;
  builtIn: boolean;
  status: "active" | "hidden";
  /** Set for user-uploaded custom icons; absent for built-ins. */
  ownerId?: string;
};

const iconSeeds: Array<[string, string, TransportMode, string, string?]> = [
  ["footprints-classic", "足跡", "walk", "/icons/footprints-left.svg", "/icons/footprints-right.svg"],
  ["plane-classic", "飛行機", "plane", "/icons/plane.svg"],
  ["bus-classic", "バス", "bus", "/icons/bus.svg"],
  ["train-classic", "電車", "train", "/icons/train.svg"],
  ["motorcycle-classic", "バイク", "motorcycle", "/icons/motorcycle.svg"],
  ["ship-classic", "船", "ship", "/icons/ship.svg"],
  ["taxi-classic", "タクシー", "taxi", "/icons/taxi.svg"],
];

export const defaultTravelIcons: TravelIcon[] = iconSeeds.map(
  ([id, name, mode, assetUrl, assetUrlAlt]) => ({
    id,
    name,
    mode,
    assetUrl,
    assetUrlAlt,
    builtIn: true,
    status: "active",
  }),
);
