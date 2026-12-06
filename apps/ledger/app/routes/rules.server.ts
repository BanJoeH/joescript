import { redirect } from "react-router";

import { getString } from "~/lib/forms.server";
import { loadRuleWindow, requireLedger } from "~/services/request.server";
import { overviewRules } from "~/services/rule-preview";
import { createRulesService } from "~/services/rules.service";

import type { Route } from "./+types/rules";

export async function loader({ request }: Route.LoaderArgs) {
  const { db, data } = await requireLedger(request);
  const definitions = await createRulesService(db).list();
  const { range, rows } = await loadRuleWindow(data);
  return { rules: definitions, range, overview: overviewRules(definitions, rows) };
}

export async function action({ request }: Route.ActionArgs) {
  const { db } = await requireLedger(request);
  const service = createRulesService(db);
  const formData = await request.formData();
  const intent = getString(formData, "intent");
  const id = getString(formData, "id");

  if (intent === "up" || intent === "down") {
    await service.move(id, intent);
    throw redirect("/rules");
  }
  if (intent === "enable" || intent === "disable") {
    const found = await service.setEnabled(id, intent === "enable");
    if (!found) return { error: "That rule no longer exists." };
    throw redirect("/rules");
  }
  return { error: "Unknown action." };
}
