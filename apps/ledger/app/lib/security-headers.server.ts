import { themeInitScript } from "~/lib/theme";

export function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

let themeScriptHash: Promise<string> | null = null;

/** CSP hash for the inline theme script in `root.tsx`, so it runs without a nonce prop. */
export function getThemeScriptHash() {
  themeScriptHash ??= crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(themeInitScript))
    .then((digest) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`);
  return themeScriptHash;
}

export function buildContentSecurityPolicy(nonce: string, themeHash: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${themeHash}`,
    // Recharts and React `style` props need inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Adds security headers to every Worker response. CSP is skipped in Vite dev (HMR needs inline scripts). */
export function withSecurityHeaders(response: Response, csp: string | null) {
  const secured = new Response(response.body, response);
  const headers = secured.headers;
  if (csp) headers.set("Content-Security-Policy", csp);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  if (!headers.has("Cache-Control")) {
    // Pages contain private financial data; never let a shared cache keep them.
    headers.set("Cache-Control", "private, no-store");
  }
  return secured;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Blocks cross-site form posts: every state-changing request must come from this origin. */
export function isSameOriginWrite(request: Request) {
  if (SAFE_METHODS.has(request.method)) return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}
