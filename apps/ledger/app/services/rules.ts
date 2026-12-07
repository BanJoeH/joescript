/**
 * Rule matching, shared by the dashboard engine, the transactions page and the
 * rules preview. Pure: no database access.
 */

export type RuleKind = "commitment" | "group" | "watch";

export type RuleDefinition = {
  id: string;
  kind: RuleKind;
  name: string;
  sortOrder: number;
  enabled: boolean;
  categories: string[];
  pattern: string | null;
  excludePattern: string | null;
  caseInsensitive: boolean;
  /** Monthly target for flexible groups and watch-list items, in pence. */
  monthlyTargetPence: number | null;
};

export type CompiledRule = RuleDefinition & {
  categorySet: Set<string>;
  regex: RegExp | null;
  excludeRegex: RegExp | null;
};

export type MatchInput = { category: string; payee: string };

export const MAX_PATTERN_LENGTH = 200;

/**
 * Validates a user-entered pattern. Length-capped and rejects nested
 * quantifiers like `(a+)+`, the usual cause of catastrophic backtracking.
 * Returns an error message, or null when the pattern is fine.
 */
export function validatePattern(pattern: string): string | null {
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return `Keep patterns under ${MAX_PATTERN_LENGTH} characters.`;
  }
  if (/\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*[+*{]/.test(pattern)) {
    return "Nested repeats like (a+)+ are not allowed.";
  }
  try {
    new RegExp(pattern);
  } catch {
    return "That is not a valid pattern.";
  }
  return null;
}

function compilePattern(pattern: string | null, caseInsensitive: boolean) {
  if (!pattern) return null;
  if (validatePattern(pattern)) return null;
  return new RegExp(pattern, caseInsensitive ? "i" : "");
}

function byOrder(a: RuleDefinition, b: RuleDefinition) {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

export function compileRules(definitions: RuleDefinition[]): CompiledRule[] {
  return definitions
    .filter((rule) => rule.enabled)
    .sort(byOrder)
    .map((rule) => ({
      ...rule,
      categorySet: new Set(rule.categories),
      regex: compilePattern(rule.pattern, rule.caseInsensitive),
      excludeRegex: compilePattern(rule.excludePattern, rule.caseInsensitive),
    }));
}

/** (category in list OR pattern matches payee) AND exclude pattern does not match. */
export function ruleMatches(rule: CompiledRule, input: MatchInput) {
  const included = rule.categorySet.has(input.category) || (rule.regex?.test(input.payee) ?? false);
  if (!included) return false;
  return !(rule.excludeRegex?.test(input.payee) ?? false);
}

export type RuleSet = {
  commitments: CompiledRule[];
  groups: CompiledRule[];
  watch: CompiledRule[];
};

export function buildRuleSet(definitions: RuleDefinition[]): RuleSet {
  const compiled = compileRules(definitions);
  return {
    commitments: compiled.filter((rule) => rule.kind === "commitment"),
    groups: compiled.filter((rule) => rule.kind === "group"),
    watch: compiled.filter((rule) => rule.kind === "watch"),
  };
}

export const OTHER_FLEXIBLE = "Other flexible";

export type Classification = {
  bucket: "commitment" | "flexible";
  /** The commitment or group rule that matched; null for "Other flexible". */
  ruleId: string | null;
  /** Commitment rule name, group name, or "Other flexible". */
  label: string;
  watchIds: string[];
};

/**
 * Commitment rules first, then flexible groups in order: the first match wins.
 * Unmatched spending is "Other flexible". Watch-list rules are checked
 * separately, and one row can match several.
 */
export function classify(rules: RuleSet, input: MatchInput): Classification {
  const watchIds = rules.watch.filter((rule) => ruleMatches(rule, input)).map((rule) => rule.id);

  const commitment = rules.commitments.find((rule) => ruleMatches(rule, input));
  if (commitment) {
    return { bucket: "commitment", ruleId: commitment.id, label: commitment.name, watchIds };
  }
  const group = rules.groups.find((rule) => ruleMatches(rule, input));
  if (group) {
    return { bucket: "flexible", ruleId: group.id, label: group.name, watchIds };
  }
  return { bucket: "flexible", ruleId: null, label: OTHER_FLEXIBLE, watchIds };
}
