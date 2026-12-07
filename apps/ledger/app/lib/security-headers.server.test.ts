import { describe, expect, it } from "vitest";

import {
  buildContentSecurityPolicy,
  isSameOriginWrite,
  withSecurityHeaders,
} from "~/lib/security-headers.server";

describe("isSameOriginWrite", () => {
  const url = "https://ledger.joescript.io/sync";

  it("allows reads without an Origin header", () => {
    expect(isSameOriginWrite(new Request(url))).toBe(true);
  });

  it("allows same-origin posts", () => {
    const request = new Request(url, {
      method: "POST",
      headers: { origin: "https://ledger.joescript.io" },
    });
    expect(isSameOriginWrite(request)).toBe(true);
  });

  it("blocks cross-site or origin-less posts", () => {
    expect(
      isSameOriginWrite(
        new Request(url, { method: "POST", headers: { origin: "https://evil.example" } }),
      ),
    ).toBe(false);
    expect(isSameOriginWrite(new Request(url, { method: "POST" }))).toBe(false);
  });
});

describe("withSecurityHeaders", () => {
  it("adds CSP, framing, and no-store caching", () => {
    const csp = buildContentSecurityPolicy("abc", "'sha256-xyz'");
    const response = withSecurityHeaders(new Response("ok"), csp);
    expect(response.headers.get("Content-Security-Policy")).toContain(
      "script-src 'self' 'nonce-abc'",
    );
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps an existing Cache-Control for static assets", () => {
    const response = withSecurityHeaders(
      new Response("ok", { headers: { "Cache-Control": "public, max-age=60" } }),
      null,
    );
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
    expect(response.headers.has("Content-Security-Policy")).toBe(false);
  });
});
