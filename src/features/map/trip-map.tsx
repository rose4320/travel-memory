"use client";

import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useRef } from "react";
import { getPublicEnv } from "@/lib/env";
import { evenlySpacedPointsAlongRoute, interpolateAlongRoute } from "@/features/trips/geo";
import type { TripSegment, TripStop } from "@/features/trips/types";
import type { TravelIcon } from "@/features/icons/catalog";
import { resolveIconVisual } from "@/features/icons/orientation";

/** Sets an icon `<img>`'s sprite and transform per its mode's orientation behavior. */
function applyIconOrientation(
  img: HTMLImageElement,
  icon: TravelIcon,
  bearingDeg: number,
  alternatePhase: boolean,
) {
  const visual = resolveIconVisual(icon, bearingDeg, alternatePhase);
  img.src = visual.assetUrl;
  img.style.transform = visual.transform;
}

export type TripMapProps = {
  stops: TripStop[];
  segments: TripSegment[];
  icons: TravelIcon[];
  isPlaying: boolean;
};

const ANIMATION_DURATION_MS = 4000;

export function TripMap({ stops, segments, icons, isPlaying }: TripMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const stampedMarkersRef = useRef<mapboxgl.Marker[]>([]);
  const movingMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const env = getPublicEnv();
    mapboxgl.accessToken = env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/light-v11",
      center: [0, 20],
      zoom: 1.4,
    });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyStopsAndRoutes = () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = stops.map((stop, index) => {
        const el = document.createElement("div");
        el.className = "trip-map-stop-marker";
        el.textContent = String(index + 1);
        return new mapboxgl.Marker({ element: el })
          .setLngLat([stop.position.longitude, stop.position.latitude])
          .setPopup(new mapboxgl.Popup({ offset: 16 }).setText(`${index + 1}. ${stop.title}`))
          .addTo(map);
      });

      const sourceId = "trip-routes";
      const geojson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: segments
          .filter((segment) => segment.routeGeoJson)
          .map((segment) => ({
            type: "Feature",
            geometry: segment.routeGeoJson as GeoJSON.LineString,
            properties: { segmentId: segment.id },
          })),
      };

      const existingSource = map.getSource(sourceId) as mapboxgl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(geojson);
      } else {
        map.addSource(sourceId, { type: "geojson", data: geojson });
        map.addLayer({
          id: "trip-routes-line",
          type: "line",
          source: sourceId,
          paint: {
            "line-color": "#ff785a",
            "line-width": 3,
            "line-dasharray": [0.2, 1.6],
          },
        });
      }

      stampedMarkersRef.current.forEach((marker) => marker.remove());
      stampedMarkersRef.current = segments.flatMap((segment) => {
        const icon = icons.find((candidate) => candidate.id === segment.iconId);
        if (!segment.routeGeoJson || !icon) return [];

        return evenlySpacedPointsAlongRoute(
          segment.routeGeoJson.coordinates,
          segment.iconCount,
        ).map(({ position, bearingDeg }, index) => {
          const el = document.createElement("div");
          el.className = "trip-map-stamped-icon";
          const img = document.createElement("img");
          img.alt = icon.name;
          img.width = 18;
          img.height = 18;
          applyIconOrientation(img, icon, bearingDeg, index % 2 === 1);
          el.appendChild(img);
          return new mapboxgl.Marker({ element: el, rotationAlignment: "map" })
            .setLngLat([position.longitude, position.latitude])
            .addTo(map);
        });
      });

      if (stops.length > 0) {
        const first = stops[0].position;
        const bounds = stops.reduce(
          (acc, stop) => acc.extend([stop.position.longitude, stop.position.latitude]),
          new mapboxgl.LngLatBounds(
            [first.longitude, first.latitude],
            [first.longitude, first.latitude],
          ),
        );
        map.fitBounds(bounds, { padding: 72, maxZoom: 10, duration: 600 });
      }
    };

    if (map.isStyleLoaded()) {
      applyStopsAndRoutes();
    } else {
      map.once("load", applyStopsAndRoutes);
    }
  }, [stops, segments, icons]);

  useEffect(() => {
    const map = mapRef.current;
    movingMarkerRef.current?.remove();
    movingMarkerRef.current = null;
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (!map || !isPlaying) return;

    // Ordered, animatable legs (stop-visit order), skipping any leg missing a
    // resolved route or icon — mirrors orderedSegments in travel-workspace.tsx
    // so the preview plays the whole trip start to finish, not just whichever
    // segment happens to be selected for editing.
    const playlist: Array<{ coordinates: Array<[number, number]>; icon: TravelIcon }> = [];
    for (let i = 0; i < stops.length - 1; i += 1) {
      const fromStop = stops[i];
      const toStop = stops[i + 1];
      const segment = segments.find(
        (candidate) => candidate.fromStopId === fromStop.id && candidate.toStopId === toStop.id,
      );
      const icon = icons.find((candidate) => candidate.id === segment?.iconId);
      if (segment?.routeGeoJson && icon) {
        playlist.push({ coordinates: segment.routeGeoJson.coordinates, icon });
      }
    }
    if (playlist.length === 0) return;

    const el = document.createElement("div");
    el.className = "trip-map-moving-icon";
    const img = document.createElement("img");
    img.width = 26;
    img.height = 26;
    el.appendChild(img);

    const marker = new mapboxgl.Marker({ element: el, rotationAlignment: "map" })
      .setLngLat([0, 0])
      .addTo(map);
    movingMarkerRef.current = marker;

    const STEP_PHASE_MS = 400;
    let legIndex = 0;
    let legStartedAt = performance.now();

    const tick = (now: number) => {
      let elapsed = now - legStartedAt;
      if (elapsed >= ANIMATION_DURATION_MS) {
        legIndex = (legIndex + 1) % playlist.length;
        legStartedAt = now;
        elapsed = 0;
      }
      const leg = playlist[legIndex];
      const t = elapsed / ANIMATION_DURATION_MS;
      const { position, bearingDeg } = interpolateAlongRoute(leg.coordinates, t);
      marker.setLngLat([position.longitude, position.latitude]);
      const alternatePhase = Math.floor(elapsed / STEP_PHASE_MS) % 2 === 1;
      img.alt = leg.icon.name;
      applyIconOrientation(img, leg.icon, bearingDeg, alternatePhase);
      animationFrameRef.current = requestAnimationFrame(tick);
    };
    animationFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [stops, segments, icons, isPlaying]);

  return <div ref={containerRef} className="h-full w-full" />;
}
