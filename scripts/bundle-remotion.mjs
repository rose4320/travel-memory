#!/usr/bin/env node
import { bundle } from "@remotion/bundler";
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
