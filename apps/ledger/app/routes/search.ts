import { buildSearchIndex } from "~/services/quick-search";
import { loadRuleWindow, requireLedger } from "~/services/request.server";
import { createRulesService } from "~/services/rules.service";

import type { Route } from "./+types/search";

/**
 * The ⌘K index, signed-in only like every other route. Built from the last
 * year of spending; the browser filters it, so typing makes no requests.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const { db, data } = await requireLedger(request);
  const [rules, categories, { rows }] = await Promise.all([
    createRulesService(db).list(),
    data.categories(),
    loadRuleWindow(data),
  ]);
  return Response.json(
    { entries: buildSearchIndex({ rows, rules, categories }) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
