/**
 * Parses and validates the rule editor form. Pure, so it is shared by the
 * save and preview actions and unit-tested without a database.
 */

import { type RuleKind, validatePattern } from "~/services/rules";

export const RULE_KINDS: RuleKind[] = ["commitment", "group", "watch"];
export const MAX_RULE_NAME = 60;
export const MAX_RULE_CATEGORIES = 30;
export const MAX_CATEGORY_NAME = 60;

export const RULE_KIND_LABELS: Record<RuleKind, { title: string; singular: string }> = {
  commitment: { title: "Commitments", singular: "Commitment" },
  group: { title: "Flexible groups", singular: "Flexible group" },
  watch: { title: "Watch list", singular: "Watch-list item" },
};

export function isRuleKind(value: unknown): value is RuleKind {
  return typeof value === "string" && (RULE_KINDS as string[]).includes(value);
}

export type RuleInput = {
  kind: RuleKind;
  name: string;
  enabled: boolean;
  categories: string[];
  pattern: string | null;
  excludePattern: string | null;
  caseInsensitive: boolean;
};

export type RuleFormErrors = Partial<Record<keyof RuleInput | "form", string>>;

export type RuleFormResult =
  | { ok: true; value: RuleInput }
  | { ok: false; errors: RuleFormErrors; value: RuleInput };

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function parseRuleForm(formData: FormData): RuleFormResult {
  const rawKind = text(formData, "kind");
  const categories = [
    ...new Set(
      formData
        .getAll("categories")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  const value: RuleInput = {
    kind: isRuleKind(rawKind) ? rawKind : "group",
    name: text(formData, "name"),
    enabled: formData.get("enabled") === "on",
    categories,
    pattern: text(formData, "pattern") || null,
    excludePattern: text(formData, "excludePattern") || null,
    caseInsensitive: formData.get("caseInsensitive") === "on",
  };

  const errors: RuleFormErrors = {};
  if (!isRuleKind(rawKind)) errors.kind = "Choose what kind of rule this is.";
  if (!value.name) errors.name = "Give the rule a name.";
  else if (value.name.length > MAX_RULE_NAME)
    errors.name = `Keep names under ${MAX_RULE_NAME} characters.`;
  if (categories.length > MAX_RULE_CATEGORIES)
    errors.categories = `Pick at most ${MAX_RULE_CATEGORIES} categories.`;
  else if (categories.some((category) => category.length > MAX_CATEGORY_NAME))
    errors.categories = "One of those categories is too long.";

  if (value.pattern) {
    const problem = validatePattern(value.pattern);
    if (problem) errors.pattern = problem;
  }
  if (value.excludePattern) {
    const problem = validatePattern(value.excludePattern);
    if (problem) errors.excludePattern = problem;
  }
  if (categories.length === 0 && !value.pattern && !errors.pattern) {
    errors.form = "Pick at least one category or enter a payee pattern.";
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors, value } : { ok: true, value };
}
