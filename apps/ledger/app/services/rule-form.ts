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

/** Commitments are fixed, so only flexible groups and watch-list items take a target. */
export function takesTarget(kind: RuleKind) {
  return kind !== "commitment";
}

export const MAX_TARGET_POUNDS = 100_000;

/** "£120", "120.50" or "1,200" → pence. Empty → null. Invalid → NaN. */
export function parseTargetPence(raw: string) {
  const cleaned = raw.replace(/[£,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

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
  monthlyTargetPence: number | null;
};

export type RuleFormErrors = Partial<Record<keyof RuleInput | "form", string>>;

export type RuleFormResult =
  | { ok: true; value: RuleInput }
  | { ok: false; errors: RuleFormErrors; value: RuleInput };

function text(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** Line breaks are never meant: the field wraps, and a pasted one would become part of the regex. */
function pattern(formData: FormData, key: string) {
  return text(formData, key).replace(/[\r\n]+/g, "") || null;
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
  const kind = isRuleKind(rawKind) ? rawKind : "group";
  const target = takesTarget(kind) ? parseTargetPence(text(formData, "monthlyTarget")) : null;
  const value: RuleInput = {
    kind,
    name: text(formData, "name"),
    enabled: formData.get("enabled") === "on",
    categories,
    pattern: pattern(formData, "pattern"),
    excludePattern: pattern(formData, "excludePattern"),
    caseInsensitive: formData.get("caseInsensitive") === "on",
    monthlyTargetPence: target !== null && Number.isFinite(target) ? target : null,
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
  if (target !== null && (!Number.isFinite(target) || target <= 0)) {
    errors.monthlyTargetPence = "Enter a target in pounds, like 120 or 85.50.";
  } else if (target !== null && target > MAX_TARGET_POUNDS * 100) {
    errors.monthlyTargetPence = "That target is too large.";
  }
  if (categories.length === 0 && !value.pattern && !errors.pattern) {
    errors.form = "Pick at least one category or enter a payee pattern.";
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors, value } : { ok: true, value };
}
