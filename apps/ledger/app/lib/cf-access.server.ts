/**
 * Defence in depth behind Cloudflare Access: Access already blocks anyone who
 * has not signed in at the edge, and the Worker re-checks the signed token it
 * forwards so a misconfigured Access policy (or any route that skips Access)
 * cannot reach the app.
 *
 * https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 */

export const ACCESS_JWT_HEADER = "cf-access-jwt-assertion";

const CLOCK_SKEW_SECONDS = 60;
const CERTS_TTL_MS = 60 * 60 * 1000;

type Jwk = JsonWebKey & { kid?: string };

type AccessClaims = {
  aud?: string | string[];
  email?: string;
  exp?: number;
  nbf?: number;
  iss?: string;
};

export type AccessConfig = {
  teamDomain: string;
  aud: string;
};

export type AccessResult = { ok: true; email: string } | { ok: false; reason: string };

type CertsCache = {
  teamDomain: string;
  fetchedAt: number;
  keys: Map<string, CryptoKey>;
};

let certsCache: CertsCache | null = null;

export function clearAccessCertsCacheForTests() {
  certsCache = null;
}

/** Accepts `team.cloudflareaccess.com` or `https://team.cloudflareaccess.com/`. */
export function normalizeTeamDomain(value: string) {
  return value
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

export function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJson<T>(segment: string): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment))) as T;
  } catch {
    return null;
  }
}

async function loadKeys(teamDomain: string, fetchImpl: typeof fetch, forceRefresh: boolean) {
  const fresh =
    certsCache &&
    certsCache.teamDomain === teamDomain &&
    Date.now() - certsCache.fetchedAt < CERTS_TTL_MS;
  if (fresh && !forceRefresh && certsCache) {
    return certsCache.keys;
  }

  const response = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) {
    throw new Error(`Access certs request failed (${response.status})`);
  }
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    keys.set(jwk.kid, key);
  }

  certsCache = { teamDomain, fetchedAt: Date.now(), keys };
  return keys;
}

export async function verifyAccessJwt(
  token: string | null,
  config: AccessConfig,
  options: { fetchImpl?: typeof fetch; now?: number } = {},
): Promise<AccessResult> {
  if (!token) return { ok: false, reason: "missing token" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed token" };
  const [headerSegment, payloadSegment, signatureSegment] = parts as [string, string, string];

  const header = decodeJson<{ alg?: string; kid?: string }>(headerSegment);
  const claims = decodeJson<AccessClaims>(payloadSegment);
  if (!header || !claims) return { ok: false, reason: "malformed token" };
  if (header.alg !== "RS256" || !header.kid) return { ok: false, reason: "unsupported token" };

  const teamDomain = normalizeTeamDomain(config.teamDomain);
  const fetchImpl = options.fetchImpl ?? fetch;

  let keys = await loadKeys(teamDomain, fetchImpl, false);
  if (!keys.has(header.kid)) {
    // Keys rotate; refresh once before giving up.
    keys = await loadKeys(teamDomain, fetchImpl, true);
  }
  const key = keys.get(header.kid);
  if (!key) return { ok: false, reason: "unknown signing key" };

  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlToBytes(signatureSegment),
    new TextEncoder().encode(`${headerSegment}.${payloadSegment}`),
  );
  if (!valid) return { ok: false, reason: "bad signature" };

  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(config.aud)) return { ok: false, reason: "wrong audience" };
  if (claims.iss !== `https://${teamDomain}`) return { ok: false, reason: "wrong issuer" };
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_SECONDS < now) {
    return { ok: false, reason: "expired" };
  }
  if (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_SECONDS > now) {
    return { ok: false, reason: "not yet valid" };
  }
  if (!claims.email) return { ok: false, reason: "no email" };

  return { ok: true, email: claims.email };
}
