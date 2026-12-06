import { sanitizeClientErrorReport } from "~/lib/client-error-report";

import type { Route } from "./+types/api.client-errors";

/** Largest body read; anything bigger is dropped. */
const MAX_BODY_BYTES = 16_000;

/**
 * Browser errors from Pantri pages, written to the Worker's logs (Cloudflare →
 * Workers → pantri-prod → Logs, search "[client-error]"). Same-origin only.
 */
export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  const length = Number(request.headers.get("Content-Length") ?? 0);
  if (length > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }

  const report = sanitizeClientErrorReport(body);
  if (report) console.error("[client-error]", JSON.stringify(report));
  return new Response(null, { status: 204 });
}
