#!/usr/bin/env node
import { bundle } from "@remotion/bundler";
import { chmod, cp, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const entryPoint = path.join(rootDir, "src/remotion/index.tsx");
const outDir = path.join(rootDir, ".remotion-bundle");

const bundleLocation = await bundle({
  entryPoint,
  outDir,
  onProgress: () => {},
  webpackOverride: (config) => ({
    ...config,
    // No sourcemaps: they're not needed to render, and Vercel's deployed
    // function output doesn't reliably include the .map files even when
    // outputFileTracingIncludes matches .remotion-bundle/**/* — Remotion's
    // headless-Chromium static server then 500s on the missing sourceMappingURL
    // target (ENOENT opening bundle.js.map), even though it works locally.
    devtool: false,
    resolve: {
      ...config.resolve,
      alias: {
        ...config.resolve?.alias,
        "@": path.join(rootDir, "src"),
      },
    },
  }),
});

console.log(`Remotion bundle written to ${bundleLocation}`);

// The headless browser itself is handled separately per environment:
// locally (Windows/Mac dev), Remotion auto-downloads/caches its own Chrome
// Headless Shell on first render, same as always. On Vercel (Linux), that
// same downloaded shell fails to launch — Vercel's Functions runtime is
// missing shared libraries (e.g. libnspr4.so) that a normal desktop/server
// Linux would have, which is *the* well-known Chromium-on-Lambda problem —
// so src/features/video/render.ts uses @sparticuz/chromium there instead,
// a Chromium build specifically bundled with everything Lambda-style
// runtimes lack. It self-extracts to /tmp on first use, but its own
// brotli-compressed `bin/` assets have the same node_modules-tracing
// problem as the compositor binary below, so they're copied out here too.
const runtimeDir = path.join(rootDir, ".remotion-runtime");

const chromiumBinSrcDir = path.join(rootDir, "node_modules/@sparticuz/chromium/bin");
const chromiumBinDestDir = path.join(runtimeDir, "chromium-bin");
await mkdir(chromiumBinDestDir, { recursive: true });
await cp(chromiumBinSrcDir, chromiumBinDestDir, { recursive: true });

// The native compositor binary (an optional dependency resolved per
// platform, e.g. @remotion/compositor-linux-x64-gnu on Vercel) IS needed
// here: Vercel's outputFileTracingIncludes reliably ships extra
// project-root globs (.remotion-bundle itself proves this) but silently
// drops node_modules-rooted ones, so it's copied out to a project-root
// directory, which render.ts points Remotion at via `binariesDirectory`.
const compositorScopeDir = path.join(rootDir, "node_modules/@remotion");
const compositorEntries = await readdir(compositorScopeDir, { withFileTypes: true });
const compositorDirName = compositorEntries.find(
  (entry) => entry.isDirectory() && entry.name.startsWith("compositor-"),
)?.name;
if (!compositorDirName) {
  throw new Error("No @remotion/compositor-* package found in node_modules/@remotion");
}
const compositorDestDir = path.join(runtimeDir, "compositor");
await mkdir(compositorDestDir, { recursive: true });
await cp(path.join(compositorScopeDir, compositorDirName), compositorDestDir, { recursive: true });
// fs.cp() copies file content but doesn't reliably preserve the source's
// executable bit (unlike a real `cp -p`) — chmod explicitly right after, or
// the binaries fail to launch (exit 127) once deployed.
await Promise.all(
  ["remotion", "ffmpeg", "ffprobe"].map((name) =>
    chmod(path.join(compositorDestDir, name), 0o755).catch(() => {}),
  ),
);

console.log(`Remotion compositor binary written to ${compositorDestDir}`);
