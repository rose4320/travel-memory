#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
loadEnvLocal(path.join(rootDir, ".env"));
loadEnvLocal(path.join(rootDir, ".env.local"));

// Mirrors src/features/icons/catalog.ts. Duplicated here (plain JS, no TS
// build step) so this script runs standalone via `node scripts/seed-icons.mjs`.
const iconSeeds = [
  ["footprints-classic", "足跡", "walk", "/icons/footprints-left.svg", "/icons/footprints-right.svg"],
  ["plane-classic", "飛行機", "plane", "/icons/plane.svg"],
  ["bus-classic", "バス", "bus", "/icons/bus.svg"],
  ["train-classic", "電車", "train", "/icons/train.svg"],
  ["motorcycle-classic", "バイク", "motorcycle", "/icons/motorcycle.svg"],
  ["ship-classic", "船", "ship", "/icons/ship.svg"],
  ["taxi-classic", "タクシー", "taxi", "/icons/taxi.svg"],
];

// Quoted values (e.g. a PEM private key with literal \n escapes) can span
// multiple physical lines, so this parses across the whole file rather than
// line-by-line.
function loadEnvLocal(filePath) {
  if (!existsSync(filePath)) return;
  const contents = readFileSync(filePath, "utf-8");
  const pattern = /^([A-Za-z_][A-Za-z0-9_]*)=(?:"([\s\S]*?)"|'([\s\S]*?)'|(.*))$/gm;
  let match;
  while ((match = pattern.exec(contents))) {
    const [, key, doubleQuoted, singleQuoted, bare] = match;
    const value = doubleQuoted ?? singleQuoted ?? bare.trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getFirestoreAdmin() {
  const projectId = requireEnv("FIREBASE_ADMIN_PROJECT_ID");
  const clientEmail = requireEnv("FIREBASE_ADMIN_CLIENT_EMAIL");
  const privateKey = requireEnv("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n");
  const storageBucket = requireEnv("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET");

  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      storageBucket,
    });

  return getFirestore(app);
}

async function main() {
  const db = getFirestoreAdmin();
  const batch = db.batch();

  for (const [id, name, mode, assetUrl, assetUrlAlt] of iconSeeds) {
    const ref = db.collection("icons").doc(id);
    const data = { name, mode, assetUrl, builtIn: true, status: "active" };
    if (assetUrlAlt) data.assetUrlAlt = assetUrlAlt;
    batch.set(ref, data, { merge: true });
  }

  await batch.commit();
  console.log(`Seeded ${iconSeeds.length} icons into the "icons" collection.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
