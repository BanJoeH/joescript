import { createRequestHandler, RouterContextProvider } from "react-router";

import { isEmailAllowed } from "~/lib/access.server";
import { ACCESS_JWT_HEADER, verifyAccessJwt } from "~/lib/cf-access.server";
import { createDb } from "~/lib/db.server";
import { type LedgerEnv, parseLedgerEnv } from "~/lib/env.server";
import { cspNonceContext } from "~/lib/request-context";
import {
  buildContentSecurityPolicy,
  createNonce,
  getThemeScriptHash,
  isSameOriginWrite,
  withSecurityHeaders,
} from "~/lib/security-headers.server";
import { runLedgerSync } from "~/services/ledger-sync.server";
import { cronSyncMode } from "~/services/sync.service";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

function plain(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Returns a response to send instead of the app, or null when the request may continue. */
async function checkAccess(request: Request, env: LedgerEnv) {
  if (!env.ENFORCE_ACCESS) return null;

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    // Fail closed: a deployed Worker without Access settings serves nothing.
    console.error("ledger: ENFORCE_ACCESS is on but ACCESS_TEAM_DOMAIN / ACCESS_AUD are unset");
    return plain(503, "Ledger is not configured.");
  }

  const result = await verifyAccessJwt(request.headers.get(ACCESS_JWT_HEADER), {
    teamDomain: env.ACCESS_TEAM_DOMAIN,
    aud: env.ACCESS_AUD,
  });
  if (!result.ok) {
    console.warn(`ledger: Access check failed (${result.reason})`);
    return plain(403, "Forbidden");
  }

  if (!(await isEmailAllowed(createDb(env), result.email))) {
    console.warn("ledger: Access identity is not on the allow list");
    return plain(403, "Forbidden");
  }

  return null;
}

export default {
  async fetch(request, rawEnv) {
    const env = parseLedgerEnv(rawEnv);

    const blocked = await checkAccess(request, env);
    if (blocked) return withSecurityHeaders(blocked, null);

    if (!isSameOriginWrite(request)) {
      return withSecurityHeaders(plain(403, "Cross-site request blocked."), null);
    }

    // CSP (and so the nonce) only applies to production builds; Vite dev needs inline scripts.
    const nonce = import.meta.env.DEV ? "" : createNonce();
    const context = new RouterContextProvider();
    context.set(cspNonceContext, nonce);

    const response = await requestHandler(request, context);
    const csp = nonce ? buildContentSecurityPolicy(nonce, await getThemeScriptHash()) : null;
    return withSecurityHeaders(response, csp);
  },

  // Cron Triggers call this directly; there is no HTTP route to it.
  async scheduled(controller, rawEnv, ctx) {
    const env = parseLedgerEnv(rawEnv);
    ctx.waitUntil(
      runLedgerSync(env, { trigger: "cron", mode: cronSyncMode(controller.scheduledTime) }),
    );
  },
} satisfies ExportedHandler<Env>;
