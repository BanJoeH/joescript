import type { RuleDefinition } from "~/services/rules";

type RuleSummaryProps = {
  rule: Pick<RuleDefinition, "categories" | "pattern" | "excludePattern" | "caseInsensitive">;
};

/**
 * A pattern has no spaces, so on a phone it would not wrap and would widen the
 * page. Offer a break after each `|`, and anywhere as a last resort.
 */
function Pattern({ value }: { value: string }) {
  const parts = value.split("|");
  return (
    <code className="rounded bg-muted px-1 text-foreground [overflow-wrap:anywhere]">
      {parts.map((part, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder.
        <span key={index}>
          {part}
          {index < parts.length - 1 ? (
            <>
              |<wbr />
            </>
          ) : null}
        </span>
      ))}
    </code>
  );
}

/** One line in words: "Category Bills or payee matches X, except Y". */
export function RuleSummary({ rule }: RuleSummaryProps) {
  const hasCategories = rule.categories.length > 0;
  return (
    <p className="text-xs text-muted-foreground">
      {hasCategories ? (
        <>
          {rule.categories.length === 1 ? "Category " : "Categories "}
          <span className="text-foreground">{rule.categories.join(", ")}</span>
        </>
      ) : null}
      {hasCategories && rule.pattern ? " or " : null}
      {rule.pattern ? (
        <>
          {hasCategories ? "payee" : "Payee"} matches <Pattern value={rule.pattern} />
          {rule.caseInsensitive ? " (any case)" : ""}
        </>
      ) : null}
      {rule.excludePattern ? (
        <>
          , except <Pattern value={rule.excludePattern} />
        </>
      ) : null}
    </p>
  );
}
