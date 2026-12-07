import type { RuleDefinition } from "~/services/rules";

type RuleSummaryProps = {
  rule: Pick<RuleDefinition, "categories" | "pattern" | "excludePattern" | "caseInsensitive">;
};

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-muted px-1 text-foreground">{children}</code>;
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
          {hasCategories ? "payee" : "Payee"} matches <Code>{rule.pattern}</Code>
          {rule.caseInsensitive ? " (any case)" : ""}
        </>
      ) : null}
      {rule.excludePattern ? (
        <>
          , except <Code>{rule.excludePattern}</Code>
        </>
      ) : null}
    </p>
  );
}
