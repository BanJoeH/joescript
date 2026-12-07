import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { clearAccessCertsCacheForTests, verifyAccessJwt } from "~/lib/cf-access.server";

const TEAM = "household.cloudflareaccess.com";
const AUD = "test-aud-tag";
const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;
let otherPrivateKey: CryptoKey;

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encodeJson(value: unknown) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function sign(
  claims: Record<string, unknown>,
  options: { key?: CryptoKey; kid?: string; alg?: string } = {},
) {
  const header = encodeJson({ alg: options.alg ?? "RS256", kid: options.kid ?? "kid-1" });
  const payload = encodeJson(claims);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    options.key ?? privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    aud: [AUD],
    email: "joe@example.com",
    iss: `https://${TEAM}`,
    exp: NOW / 1000 + 3600,
    nbf: NOW / 1000 - 60,
    ...overrides,
  };
}

const certsFetch = (async () =>
  new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: "kid-1" }] }), {
    status: 200,
  })) as unknown as typeof fetch;

async function verify(token: string | null) {
  return verifyAccessJwt(
    token,
    { teamDomain: TEAM, aud: AUD },
    { fetchImpl: certsFetch, now: NOW },
  );
}

beforeAll(async () => {
  const params = {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  } as const;
  const pair = (await crypto.subtle.generateKey(params, true, ["sign", "verify"])) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const other = (await crypto.subtle.generateKey(params, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  otherPrivateKey = other.privateKey;
});

afterEach(() => {
  clearAccessCertsCacheForTests();
});

describe("verifyAccessJwt", () => {
  it("accepts a valid token and returns the email", async () => {
    expect(await verify(await sign(validClaims()))).toEqual({
      ok: true,
      email: "joe@example.com",
    });
  });

  it("rejects a missing or malformed token", async () => {
    expect((await verify(null)).ok).toBe(false);
    expect((await verify("not.a-token")).ok).toBe(false);
  });

  it("rejects a token signed by another key", async () => {
    const result = await verify(await sign(validClaims(), { key: otherPrivateKey }));
    expect(result).toEqual({ ok: false, reason: "bad signature" });
  });

  it("rejects the wrong audience, issuer, or an expired token", async () => {
    expect(await verify(await sign(validClaims({ aud: ["someone-else"] })))).toEqual({
      ok: false,
      reason: "wrong audience",
    });
    expect(await verify(await sign(validClaims({ iss: "https://evil.example" })))).toEqual({
      ok: false,
      reason: "wrong issuer",
    });
    expect(await verify(await sign(validClaims({ exp: NOW / 1000 - 3600 })))).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects unsigned algorithms and unknown key ids", async () => {
    expect(await verify(await sign(validClaims(), { alg: "none" }))).toEqual({
      ok: false,
      reason: "unsupported token",
    });
    expect(await verify(await sign(validClaims(), { kid: "rotated-away" }))).toEqual({
      ok: false,
      reason: "unknown signing key",
    });
  });
});
