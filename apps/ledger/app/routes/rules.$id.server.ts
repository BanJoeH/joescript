import { redirect, data as response } from "react-router";

import { getString } from "~/lib/forms.server";
import { loadRuleWindow, requireLedger } from "~/services/request.server";
import { isRuleKind, parseRuleForm, type RuleInput } from "~/services/rule-form";
import { previewRule } from "~/services/rule-preview";
import type { RuleDefinition } from "~/services/rules";
import { createRulesService } from "~/services/rules.service";

import type { Route } from "./+types/rules.$id";

const NEW_ID = "new";

function blankRule(kind: string | null): RuleInput {
  return {
    kind: isRuleKind(kind) ? kind : "group",
    name: "",
    enabled: true,
    categories: [],
    pattern: null,
    excludePattern: null,
    caseInsensitive: true,
    monthlyTargetPence: null,
  };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { db, data } = await requireLedger(request);
  const service = createRulesService(db);
  const isNew = params.id === NEW_ID;
  const existing = isNew ? null : await service.get(params.id);
  if (!isNew && !existing) throw response("Rule not found", { status: 404 });

  const rule: RuleInput = existing ?? blankRule(new URL(request.url).searchParams.get("kind"));
  const categories = [...new Set([...(await data.categories()), ...rule.categories])].sort();
  let preview = null;
  if (existing) {
    const { rows } = await loadRuleWindow(data);
    preview = previewRule(await service.list(), existing, rows);
  }
  return { isNew, id: existing?.id ?? NEW_ID, rule, categories, preview };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { db, data } = await requireLedger(request);
  const service = createRulesService(db);
  const isNew = params.id === NEW_ID;
  const existing = isNew ? null : await service.get(params.id);
  if (!isNew && !existing) throw response("Rule not found", { status: 404 });

  const formData = await request.formData();
  const intent = getString(formData, "intent");

  if (intent === "delete" && existing) {
    await service.remove(existing.id);
    throw redirect("/rules");
  }

  const parsed = parseRuleForm(formData);
  if (!parsed.ok) return { values: parsed.value, errors: parsed.errors, preview: null };

  if (intent === "preview") {
    const sameList = existing && existing.kind === parsed.value.kind;
    const candidate: RuleDefinition = {
      ...parsed.value,
      id: existing?.id ?? "__preview__",
      sortOrder: sameList ? existing.sortOrder : await service.nextSortOrder(parsed.value.kind),
    };
    const { rows } = await loadRuleWindow(data);
    return {
      values: parsed.value,
      errors: {},
      preview: previewRule(await service.list(), candidate, rows),
    };
  }

  if (intent === "save") {
    if (existing) await service.update(existing.id, parsed.value);
    else await service.create(parsed.value);
    throw redirect("/rules");
  }

  return { values: parsed.value, errors: { form: "Unknown action." }, preview: null };
}
