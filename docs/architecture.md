# Travel Memory architecture

## Runtime boundaries

1. The Next.js client edits trips, stops, segments, icon choices, and media metadata.
2. Firebase Auth (Google Sign-In, `src/lib/firebase/use-auth.ts`) identifies the owner —
   signing in is required before a trip can be created, listed, or edited. Firestore
   stores trip documents and ordered subcollections.
3. Firebase Storage stores uploaded photos, source videos, icon assets, and rendered MP4 files.
4. Mapbox resolves places and draws routes. A segment keeps route geometry and an `iconId`.
5. MP4/GIF export creates an `exports` job document and renders synchronously
   within the triggering request (`src/app/api/trips/[tripId]/export/route.ts`),
   updating the job's status when it finishes. See "Video export" below.

## Collections

- `users/{userId}`
- `trips/{tripId}`
- `trips/{tripId}/stops/{stopId}`
- `trips/{tripId}/segments/{segmentId}`
- `trips/{tripId}/media/{mediaId}`
- `trips/{tripId}/exports/{exportId}`
- `icons/{iconId}`

## Route resolution

Each segment's `routeGeoJson` is resolved by transport mode in
`src/features/trips/routing.ts` (`resolveSegmentRoute`), called from
`upsertSegment`:

- `plane`: accurate great-circle path (`buildGreatCircleRoute` in
  `src/features/trips/geo.ts`), computed locally, no external call.
- `walk`: Mapbox Directions API, `walking` profile
  (`src/features/map/directions.ts`).
- `bus`, `taxi`, `motorcycle`, `train`: Mapbox Directions API, `driving`
  profile. There is no viable public worldwide rail-line dataset, so `train`
  deliberately reuses the road route as an approximation rather than literal
  track.
- `ship`: a real sea lane via `searoute-js`, computed server-side in
  `src/app/api/routes/sea/route.ts` (`src/features/trips/sea-route.ts`) so its
  bundled marine-network dataset never ships to the client.

Every branch falls back to the great-circle path if the external lookup fails
or returns no route, so `upsertSegment` never throws for routing reasons.

Each segment also has `iconCount` (1-12, default 1): the number of the
segment's icon stamped evenly along its route on the map
(`evenlySpacedPointsAlongRoute` in `geo.ts`), independent of the single
animated icon shown for the active segment.

## Live map preview playback

`TripMap` (`src/features/map/trip-map.tsx`) takes an `isPlaying` boolean, not a
single segment id. While playing, it builds its own ordered leg list from
`stops`/`segments` (mirroring `orderedSegments` in `travel-workspace.tsx`) and
animates through every leg in stop-visit order, each for
`ANIMATION_DURATION_MS`, advancing to the next leg and wrapping back to the
first once the last completes — a full start-to-finish trip preview, not a
loop on whichever segment happens to be selected in the icon-editing tabs
(that selection is independent, for `handleSelectTransport`/`iconByMode`
only).

## Icon orientation

`src/features/icons/orientation.ts` decides how an icon is rotated/flipped as
it moves, per transport mode (`orientationBehaviorForMode`): `plane` rotates
continuously to match bearing; `walk` alternates between two sprites
(`assetUrl`/`assetUrlAlt`, e.g. left/right footprints) rather than rotating;
`bus`/`motorcycle` only mirror horizontally when travel is westward
(`isWestward`); `ship`/`train`/`taxi` never rotate or flip. `resolveIconVisual`
is the single pure function both the live map (`trip-map.tsx`) and the video
export composition (`src/remotion/TripVideo.tsx`) call, so the two render
identically.

## Custom icons

A signed-in user can upload their own icon image per transport mode
(`uploadCustomIcon` in `src/features/icons/api.ts`), stored at
`users/{uid}/icons/{fileName}` in Storage and registered as an `icons` doc
with `ownerId` set and `builtIn: false`. Firestore/Storage rules scope a
custom icon's visibility to its owner only (built-ins stay globally visible).
The client prefers a user's own custom icon over the built-in for the same
mode (`iconByMode` in `travel-workspace.tsx`).

`listActiveIcons` (`src/features/icons/api.ts`) issues two separate queries
(`status == 'active' && builtIn == true`, and `status == 'active' && ownerId
== uid`) rather than one `status == 'active'` query, then merges the results.
Firestore only allows a `list` query when its security rule can be proven
from the query's own `where` clauses; the `icons` rule is `status == 'active'
&& (builtIn == true || (signedIn() && ownerId == uid))`, an OR a single
status filter can't prove, so Firestore rejects the whole list with
`permission-denied` — `get` on one known doc ID still succeeds, which is what
made this easy to miss. Filtering by `builtIn`/`ownerId` too satisfies each
OR branch on its own.

## Media ordering

`TripMedia` carries an explicit `order` field (0-based, per `stopId`),
separate from `createdAt`. `uploadMedia` appends new items after the current
max order for that stop; `moveMedia` (`src/features/media/api.ts`) swaps a
pair of adjacent `order` values so the gallery grid
(`src/features/media/media-gallery.tsx`) can move an item back/forward.
`subscribeMedia` sorts by `order`, and `renderTripVideo`
(`src/features/video/render.ts`) sorts photos by the same field before
building each stop's crossfade sequence, so the export mirrors the gallery
order.

## Video export

Rendering runs synchronously inside the export Route Handler (Node runtime,
`maxDuration = 300`), not as a separate background worker:

1. Mapbox GL JS (the interactive map) is not driven frame-by-frame — instead
   `src/features/video/static-map.ts` fetches one static background image per
   render via the Mapbox **Static Images API**, framed to the trip's bounding
   box with the route drawn in as a path overlay.
2. `src/features/video/map-projection.ts` converts lng/lat to pixel offsets
   against that static image's center/zoom (manual Web Mercator math), used to
   position the animated icon in `src/remotion/TripVideo.tsx`.
3. The Remotion composition is bundled at **build time**, not per-request
   (`npm run prebuild` → `scripts/bundle-remotion.mjs` → `.remotion-bundle/`,
   gitignored) since the bundle is trip-data-independent; `render.ts` passes
   that local directory as `serveUrl` to `selectComposition`/`renderMedia`.
   `renderMedia` returns an in-memory buffer (`outputLocation: null`) that's
   uploaded straight to Storage via the Admin SDK — no temp-file writes.
4. Built-in icon asset paths (e.g. `/icons/plane.svg`) must be resolved
   through Remotion's `staticFile()` inside the composition, not used as raw
   app-relative paths — they don't resolve against Remotion's own asset
   server otherwise. Custom-icon and photo URLs are already absolute Storage
   URLs and are used as-is.
5. Video clips are out of scope for v1 — only photos crossfade at each stop.

**Known deployment risk**: Remotion depends on per-platform native compositor
binaries and a managed headless Chromium download. This is verified locally
(`next build && next start`, including a real rendered MP4/GIF round-trip)
but **not** against an actual `vercel build`/deploy — whether those binaries
survive Vercel's file-tracing into the export route's function bundle is
unconfirmed from a local dev environment.

## Important invariants

- Stops have a stable order and every segment references two existing stops.
- Segments reference icons by ID so designs can be replaced or versioned.
- Stored media is never embedded in Firestore documents.
- Video rendering happens server-side only, driven by trip data already
  confirmed in Firestore; the client never renders frames itself.
- Client configuration and server credentials remain separate.
