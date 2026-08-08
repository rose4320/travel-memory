import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // searoute-js's dependency chain (geojson-path-finder -> tinyqueue) ships
  // both a CJS and an ESM build; bundling it picks the ESM entry for a plain
  // `require()` call and breaks `new Queue(...)` at runtime. Keeping it
  // external makes Node resolve it directly (its CJS "main") instead.
  //
  // remotion/@remotion/renderer/@remotion/bundler drive a headless Chromium
  // and per-platform native compositor binaries (dynamic `require()`, not
  // statically analyzable) — same class of bundling risk. Kept external for
  // the same reason. NOTE: this is verified locally (next build && next
  // start) but NOT against an actual `vercel build`; the compositor/Chromium
  // binaries surviving Vercel's file-tracing into the export route's
  // function bundle is not fully confirmed from this environment.
  serverExternalPackages: [
    "searoute-js",
    "geojson-path-finder",
    "tinyqueue",
    "remotion",
    "@remotion/renderer",
    "@remotion/bundler",
  ],
  // Ships the build-time Remotion bundle (see scripts/bundle-remotion.mjs)
  // inside the export route's serverless function, since it's referenced via
  // a dynamic path.join(process.cwd(), ...) that static tracing can't see.
  outputFileTracingIncludes: {
    "/api/trips/[tripId]/export/route": ["./.remotion-bundle/**/*"],
  },
};

export default nextConfig;
