import { decodeProtectedHeader, importX509, jwtVerify } from "jose";

const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const DEFAULT_CACHE_MS = 60 * 60 * 1000;

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (cachedCerts && cachedCerts.expiresAt > Date.now()) return cachedCerts.certs;

  const response = await fetch(CERTS_URL);
  if (!response.ok) throw new Error("Failed to fetch Google public certs");
  const certs = (await response.json()) as Record<string, string>;

  const maxAgeMatch = response.headers.get("cache-control")?.match(/max-age=(\d+)/);
  const cacheMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : DEFAULT_CACHE_MS;
  cachedCerts = { certs, expiresAt: Date.now() + cacheMs };
  return certs;
}

/**
 * Verifies a Firebase Auth ID token's signature and standard claims.
 *
 * Deliberately doesn't use `firebase-admin/auth`'s `verifyIdToken`: its
 * `jwks-rsa` dependency does a top-level `require("jose")` of an ESM-only
 * package, which crashes with `ERR_REQUIRE_ESM` under Vercel's Functions
 * runtime (works fine with `next build && next start` locally, and even
 * under a local `next build`, since Node there supports `require(esm)`).
 * Since that `require()` executes as soon as `firebase-admin/auth` is
 * imported — not only when a JWKS-specific path actually runs — the only
 * fix is to avoid importing `firebase-admin/auth` at all and verify tokens
 * ourselves against Google's public certs (the same legacy X.509 endpoint
 * `firebase-admin` itself used before it added JWKS support).
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  projectId: string,
): Promise<{ uid: string }> {
  const { kid, alg } = decodeProtectedHeader(idToken);
  if (!kid || alg !== "RS256") throw new Error("Unexpected ID token header");

  const certs = await getGoogleCerts();
  const pem = certs[kid];
  if (!pem) throw new Error("No matching Google public key for this token");

  const publicKey = await importX509(pem, "RS256");
  const { payload } = await jwtVerify(idToken, publicKey, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("ID token missing sub claim");
  }
  return { uid: payload.sub };
}
