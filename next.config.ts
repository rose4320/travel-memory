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
    // Ships a Chromium binary for Vercel's Functions runtime, see
    // src/features/video/render.ts. Same native-binary bundling risk as the
    // remotion packages above.
    "@sparticuz/chromium",
    // firebase-admin/auth pulls in jwks-rsa -> jose (ESM-only). Bundled by
    // Turbopack, jwks-rsa's require() of jose fails at runtime on Vercel
    // (ERR_REQUIRE_ESM) even though it works with `next build && next
    // start` locally. Kept external so Node resolves it directly instead.
    "firebase-admin",
  ],
  // Ships the build-time Remotion bundle and the native compositor binary
  // (see scripts/bundle-remotion.mjs) inside the export route's serverless
  // function. Both are referenced via a dynamic
  // path.join(process.cwd(), ...)/fs.existsSync at runtime, not a static
  // import, so Next.js's file tracing can't discover either on its own.
  outputFileTracingIncludes: {
    // outputFileTracingIncludes reliably ships project-root globs but
    // silently drops node_modules-rooted ones (tried node_modules/.remotion
    // and node_modules/@remotion/**/* directly — neither survived into the
    // deployed function). scripts/bundle-remotion.mjs copies the native
    // compositor binary out of node_modules into .remotion-runtime/
    // specifically so this glob works.
    "/api/trips/[tripId]/export/route": [
      "./.remotion-bundle/**/*",
      "./.remotion-runtime/**/*",
    ],
  },
};

export default nextConfig;
