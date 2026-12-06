import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  a1Range,
  clearGoogleTokenCacheForTests,
  createSheetsReader,
  parseServiceAccount,
  type ServiceAccount,
  SHEETS_SCOPE,
} from "~/lib/google-sheets.server";

let account: ServiceAccount;
let publicKey: CryptoKey;

function toPem(der: ArrayBuffer) {
  const base64 = btoa(String.fromCharCode(...new Uint8Array(der)));
  return `-----BEGIN PRIVATE KEY-----\n${base64.match(/.{1,64}/g)?.join("\n")}\n-----END PRIVATE KEY-----\n`;
}

function decodeSegment(segment: string) {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=")));
}

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  publicKey = pair.publicKey;
  account = parseServiceAccount(
    JSON.stringify({
      client_email: "ledger-sheets-reader@project.iam.gserviceaccount.com",
      private_key: toPem(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
      token_uri: "https://oauth2.googleapis.com/token",
    }),
  );
});

afterEach(() => {
  clearGoogleTokenCacheForTests();
});

describe("parseServiceAccount", () => {
  it("rejects malformed keys without echoing them", () => {
    expect(() => parseServiceAccount("{not json")).toThrow("not valid JSON");
    expect(() => parseServiceAccount("{}")).toThrow("missing client_email");
  });
});

describe("createSheetsReader", () => {
  it("exchanges a signed read-only JWT for a token, then batch-reads the ranges", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "token-1", expires_in: 3600 });
      }
      return Response.json({ valueRanges: [{ values: [["Transaction ID"]] }, {}] });
    }) as unknown as typeof fetch;

    const reader = createSheetsReader(account, fetchImpl);
    const ranges = [a1Range("Joe's tab", "1:1"), a1Range("Joe's tab", "A2:AZ")];
    expect(await reader.batchGet("sheet-1", ranges)).toEqual([[["Transaction ID"]], []]);

    const assertion = new URLSearchParams(String(calls[0]?.init?.body)).get("assertion") ?? "";
    const [header, claims, signature] = assertion.split(".") as [string, string, string];
    expect(decodeSegment(claims)).toMatchObject({
      iss: account.clientEmail,
      scope: SHEETS_SCOPE,
      aud: "https://oauth2.googleapis.com/token",
    });
    const sig = Uint8Array.from(atob(signature.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
    expect(
      await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        publicKey,
        sig,
        new TextEncoder().encode(`${header}.${claims}`),
      ),
    ).toBe(true);

    const readUrl = new URL(calls[1]?.url ?? "");
    expect(readUrl.pathname).toBe("/v4/spreadsheets/sheet-1/values:batchGet");
    expect(readUrl.searchParams.getAll("ranges")).toEqual([
      "'Joe''s tab'!1:1",
      "'Joe''s tab'!A2:AZ",
    ]);
    expect(new Headers(calls[1]?.init?.headers).get("authorization")).toBe("Bearer token-1");
    // Only GETs against the read endpoint: there is no write path.
    expect(calls[1]?.init?.method).toBeUndefined();
  });

  it("reuses the cached token and explains sharing problems", async () => {
    let tokenRequests = 0;
    const fetchImpl = (async (url: string | URL | Request) => {
      if (String(url).includes("oauth2")) {
        tokenRequests += 1;
        return Response.json({ access_token: "token-2", expires_in: 3600 });
      }
      return Response.json(
        { error: { message: "The caller does not have permission" } },
        { status: 403 },
      );
    }) as unknown as typeof fetch;

    const reader = createSheetsReader(account, fetchImpl);
    await expect(reader.batchGet("sheet-1", ["'A'!1:1"])).rejects.toThrow(
      /shared with the service account/,
    );
    await expect(reader.batchGet("sheet-1", ["'A'!1:1"])).rejects.toThrow();
    expect(tokenRequests).toBe(1);
  });
});
