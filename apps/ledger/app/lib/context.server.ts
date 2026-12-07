import { env } from "cloudflare:workers";

import { parseLedgerEnv } from "~/lib/env.server";

export function getLedgerEnv() {
  return parseLedgerEnv(env);
}
