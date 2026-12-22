# Travel Memory development guide

## Product

Travel Memory records a trip on a world map, animates a selected transport icon between ordered stops, attaches photos and videos, and exports the story as MP4.

## Stack and boundaries

- Next.js App Router, TypeScript, Tailwind CSS.
- Firebase Auth, Firestore, and Storage.
- Mapbox for maps, routes, geocoding, and camera movement.
- Remotion renderer for asynchronous MP4 generation.
- Store files in Storage; store URLs and metadata in Firestore.
- Store `iconId` on segments. Never hard-code icon asset paths into trip records.

## Repository layout

- `src/app`: routes and layouts.
- `src/components`: shared and screen-level UI.
- `src/features`: domain modules such as trips, maps, icons, and video.
- `src/lib`: Firebase, environment, and cross-cutting adapters.
- `docs`: architecture and project decisions.
- `.codex/agents`: project-scoped specialist agents.

## Ownership and sharing (mandatory)

- Trips are single-owner records. Do not implement collaborative editing, editor invitations, shared write access, or ownership transfer.
- Only the authenticated trip owner may create, update, or delete their trip and its stops, segments, media, and exports. Public visibility grants read access only to public-facing data, never write access.
- New trips must default to private. Enforce ownership on the backend, not only in the UI.
- Any future Supabase migration must preserve these boundaries with RLS and private Storage buckets; do not expose service-role credentials to clients.

## Working agreements

- Keep server-only credentials out of client modules and committed files.
- Validate external input at server boundaries with Zod.
- Preserve mobile usability and keyboard accessibility.
- Do not make network-dependent tests part of the default test suite.
- Keep Firestore and Storage rules aligned with schema changes.
- Before handoff, run `npm run check` and `npm run build`.
- Update `docs/architecture.md` when a change alters a domain boundary or data flow.
- Use specialist subagents for independent read-heavy research or review. Do not have multiple agents edit overlapping files in parallel.

## Subagent orchestration

1. The parent agent defines scope and acceptance criteria.
2. Use `architect` first when boundaries or contracts are unclear.
3. Delegate implementation by non-overlapping file ownership.
4. After implementation, run `qa_reviewer`, `security_reviewer`, and `copy_editor` as parallel read-only reviews.
5. The parent integrates findings, applies fixes, and runs the full validation commands.
6. Require each subagent to report scope, files, evidence, validation, and unresolved handoff items.

Role boundaries are documented in `docs/agents.md`. In particular, `map_experience` owns browser map behavior while `video_pipeline` owns deterministic MP4 rendering. `data_backend` implements Firebase rules while `security_reviewer` audits them.

## Definition of done

- User-visible behavior matches the accepted requirements.
- Loading, empty, failure, and retry states are covered where relevant.
- Types, lint, unit tests, and production build pass.
- No secrets or generated media are committed.
- User-facing Japanese has been checked for typos, ambiguity, and terminology consistency by `copy_editor`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
