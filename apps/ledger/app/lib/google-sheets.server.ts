/**
 * Minimal read-only Google Sheets client for Workers. Authenticates as a
 * service account by signing an RS256 JWT with WebCrypto, and only ever asks
 * for the `spreadsheets.readonly` scope. There is no write path.
 */

import type { CellValue } from "~/services/monzo-rows";

export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const FETCH_TIMEOUT_MS = 30_000;

export type ServiceAccount = {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
};

/** Errors here carry status codes and Google's message, never cell contents. */
export class GoogleApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "GoogleApiError";
  }
}

export function parseServiceAccount(json: string): ServiceAccount {
  let parsed: { client_email?: unknown; private_key?: unknown; token_uri?: unknown };
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new GoogleApiError("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.");
  }
  if (typeof parsed.client_email !== "string" || typeof parsed.private_key !== "string") {
    throw new GoogleApiError("GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }
  return {
    clientEmail: parsed.client_email,
    privateKey: parsed.private_key,
    tokenUri: typeof parsed.token_uri === "string" ? parsed.token_uri : DEFAULT_TOKEN_URI,
  };
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToPkcs8(pem: string) {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function signServiceAccountJwt(account: ServiceAccount, nowSeconds: number) {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(account.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const encoder = new TextEncoder();
  const header = base64Url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64Url(
    encoder.encode(
      JSON.stringify({
        iss: account.clientEmail,
        scope: SHEETS_SCOPE,
        aud: account.tokenUri,
        iat: nowSeconds,
        exp: nowSeconds + 3600,
      }),
    ),
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    encoder.encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

async function fetchWithTimeout(fetchImpl: typeof fetch, url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function googleErrorMessage(response: Response) {
  try {
    const body = (await response.json()) as {
      error?: { message?: string; status?: string } | string;
      error_description?: string;
    };
    if (typeof body.error === "string") return body.error_description ?? body.error;
    return body.error?.message ?? body.error?.status ?? response.statusText;
  } catch {
    return response.statusText;
  }
}

type CachedToken = { clientEmail: string; token: string; expiresAt: number };
let cachedToken: CachedToken | null = null;

export function clearGoogleTokenCacheForTests() {
  cachedToken = null;
}

export async function getAccessToken(
  account: ServiceAccount,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
) {
  if (
    cachedToken &&
    cachedToken.clientEmail === account.clientEmail &&
    cachedToken.expiresAt > now
  ) {
    return cachedToken.token;
  }

  const assertion = await signServiceAccountJwt(account, Math.floor(now / 1000));
  const response = await fetchWithTimeout(fetchImpl, account.tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new GoogleApiError(
      `Google token exchange failed (${response.status}): ${await googleErrorMessage(response)}`,
      response.status,
    );
  }
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new GoogleApiError("Google token response had no access_token.");

  cachedToken = {
    clientEmail: account.clientEmail,
    token: body.access_token,
    // Refresh a minute early.
    expiresAt: now + ((body.expires_in ?? 3600) - 60) * 1000,
  };
  return body.access_token;
}

/** `'Tab name'!A2:AZ` — quotes escaped as Sheets expects. */
export function a1Range(tabName: string, range: string) {
  return `'${tabName.replace(/'/g, "''")}'!${range}`;
}

export type SheetsReader = {
  batchGet(spreadsheetId: string, ranges: string[]): Promise<CellValue[][][]>;
};

export function createSheetsReader(
  account: ServiceAccount,
  fetchImpl: typeof fetch = fetch,
): SheetsReader {
  return {
    async batchGet(spreadsheetId, ranges) {
      const token = await getAccessToken(account, fetchImpl);
      const params = new URLSearchParams({
        majorDimension: "ROWS",
        valueRenderOption: "UNFORMATTED_VALUE",
        dateTimeRenderOption: "FORMATTED_STRING",
      });
      for (const range of ranges) params.append("ranges", range);

      const response = await fetchWithTimeout(
        fetchImpl,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const hint =
          response.status === 403 || response.status === 404
            ? " Check the sheet is shared with the service account as Viewer."
            : "";
        throw new GoogleApiError(
          `Sheets read failed (${response.status}): ${await googleErrorMessage(response)}.${hint}`,
          response.status,
        );
      }
      const body = (await response.json()) as { valueRanges?: { values?: CellValue[][] }[] };
      return ranges.map((_, index) => body.valueRanges?.[index]?.values ?? []);
    },
  };
}
