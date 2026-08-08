# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Travel Memory: a Next.js App Router web app for plotting a trip on a world map, animating a transport icon along each leg, attaching photos/videos per stop, and exporting the result as an MP4/GIF via Remotion. Firebase (Auth/Firestore/Storage) is the backend; Mapbox GL JS drives the map.

## Commands

```bash
npm install
cp .env.local.example .env.local   # fill in Firebase + Mapbox values
npm run dev                        # http://localhost:3000

npm run seed:icons                 # registers the 7 built-in icons into Firestore (requires FIREBASE_ADMIN_* creds); needed once per Firestore instance before icon selection/animation works
npm run bundle:remotion            # bundles the Remotion composition into .remotion-bundle/ (auto-runs before `build`)

npm run check                      # lint + typecheck + test — run before considering any change done
npm run build                      # also runs the Remotion bundle first (prebuild script)

npm run lint
npm run typecheck
npm run test                       # vitest run
npm run test:watch
npx vitest run src/features/trips/geo.test.ts   # single file
npx vitest run -t "test name"                   # single test by name
```

Network-dependent tests are deliberately excluded from the default suite — don't add any that hit Mapbox/Firebase over the network.

## Architecture

### Data flow and collections

Firestore: `trips/{tripId}` with subcollections `stops`, `segments`, `media`, `exports`, plus a top-level `icons` collection. Storage holds uploaded photos/videos, custom icon images, and rendered exports; Firestore only ever stores their URLs/metadata. `src/features/{trips,media,icons,video}/api.ts` are the sole read/write paths to Firestore/Storage for their domain — route through them rather than calling the Firebase SDK directly from components.

Firestore doesn't allow an array to directly contain another array, so `RouteGeoJson.coordinates` (`[lng,lat]` tuples) is stored as `{lng,lat}` maps and converted back on read (`toFirestoreRoute`/`fromFirestoreRoute` in `src/features/trips/api.ts`). Mirror that conversion in any script that writes segments directly (e.g. via the Admin SDK), or Firestore rejects the write outright.

### Route resolution (`src/features/trips/routing.ts`, `geo.ts`)

Per transport mode: `plane` gets an accurate great-circle path computed locally (no network call); `walk`/`bus`/`taxi`/`motorcycle`/`train` use the Mapbox Directions API (`train` reuses the driving route as an approximation — no public worldwide rail dataset exists); `ship` calls `/api/routes/sea` server-side (`searoute-js`, kept server-only so its bundled marine-network dataset never ships to the client). Every branch falls back to the great-circle path on failure, so `upsertSegment` never throws for routing reasons.

### Icons

Icons are data, not hard-coded assets: segments store an `iconId`, and `icons` docs (seeded via `npm run seed:icons`) carry the mode, asset URL(s), owner, and status. `resolveIconVisual` (`src/features/icons/orientation.ts`) is the single pure function both the live map (`trip-map.tsx`) and the Remotion composition (`TripVideo.tsx`) call for rotation/mirroring, so the two render identically. A signed-in user's custom icon (uploaded via `uploadCustomIcon`) is preferred over the built-in for the same mode.

**`listActiveIcons` issues two separate Firestore queries, not one.** The `icons` read rule is `status == 'active' && (builtIn == true || (signedIn() && ownerId == uid))`. Firestore only permits a `list`/query request when its rule can be proven from the query's own `where` clauses — a single `where("status","==","active")` can't prove the OR's second branch, so Firestore denies the *entire* query with `permission-denied`, even though every matching doc would individually pass (a plain `get` on one doc ID still succeeds, which is what makes this easy to miss). The fix is to filter by `builtIn`/`ownerId` too, in two queries merged client-side — keep that pattern for any new Firestore rule that ORs across `resource.data` fields the query doesn't already constrain.

### Storage rules

`allow read, write: if ... && (request.resource == null || isAllowedX())` is a trap: `request.resource` doesn't exist on a read, so referencing it inside the allowed-type/size check errors the rule out to a deny instead of short-circuiting. This let uploads succeed while the immediately-following `getDownloadURL()` always came back `storage/unauthorized`. Keep `allow read` and `allow write` as separate rules (`storage.rules`), with content-type/size checks only in `allow write`.

### Video export (`src/features/video/render.ts`, `src/remotion/`)

Rendering runs synchronously inside the export Route Handler (Node runtime, `maxDuration = 300`), not a background worker:
- The interactive map isn't driven frame-by-frame; `static-map.ts` fetches one Mapbox **Static Images API** image per render, and `map-projection.ts` does manual Web Mercator math to place the animated icon against that static image.
- The Remotion composition is bundled at **build time** (`scripts/bundle-remotion.mjs` → `.remotion-bundle/`, gitignored), not per-request, since it's trip-data-independent. `renderMedia` returns an in-memory buffer uploaded straight to Storage via the Admin SDK.
- Built-in icon paths must be resolved through Remotion's `staticFile()` inside the composition, not used as raw app-relative paths.
- A stop's photos are read in `order` ascending (not upload order — see Media ordering below) and only `kind === "photo"` is used; video clips are out of scope for v1 and are skipped entirely, even though they can be uploaded and viewed in the gallery.
- **Unverified**: whether Remotion's native compositor/headless-Chromium binaries survive Vercel's file-tracing into the export function bundle — only checked locally so far.

### Media ordering (`src/features/media/api.ts`)

`TripMedia.order` is an explicit, manually-reorderable field (set by `moveMedia`, which swaps `order` between adjacent items), separate from `createdAt`. `subscribeMedia` and the video export both sort by `order`, so gallery reordering is reflected in the exported video.

### Environment loading in standalone scripts

`scripts/*.mjs` run outside Next.js, so they parse `.env`/`.env.local` themselves — `FIREBASE_ADMIN_PRIVATE_KEY` is a quoted PEM that spans multiple physical lines in `.env`. A naive line-by-line `KEY=value` parser silently truncates it. Parse with a multiline-aware regex across the whole file (see `loadEnvLocal` in `scripts/seed-icons.mjs`), not a per-line split.

## Working agreements (from AGENTS.md)

- Validate external input at server boundaries with Zod; keep server-only credentials out of client modules.
- Keep Firestore/Storage rules aligned with schema changes.
- Update `docs/architecture.md` when a change alters a domain boundary or data flow.
- Before considering work done: `npm run check` and `npm run build`.

This repo also has Codex-specific subagents (`.codex/agents/*.toml`, roles documented in `docs/agents.md`) for a design → parallel implementation → parallel review workflow; not applicable to Claude Code sessions directly, but useful context for the division of concerns (`map_experience` owns browser map behavior, `video_pipeline` owns MP4 rendering, `data_backend` implements Firebase rules, `security_reviewer` audits them).
