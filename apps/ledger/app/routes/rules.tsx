import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Form, Link, type ShouldRevalidateFunctionArgs, useOutlet } from "react-router";

import { RuleSummary } from "~/components/rules/rule-summary";
import { SidePanel } from "~/components/side-panel";
import { Button } from "~/components/ui/button";
import { formatPounds } from "~/lib/money";
import { monthLabel } from "~/lib/months";
import { cn } from "~/lib/utils";
import { RULE_KIND_LABELS, RULE_KINDS } from "~/services/rule-form";
import type { RuleStats } from "~/services/rule-preview";
import { OTHER_FLEXIBLE, type RuleDefinition, type RuleKind } from "~/services/rules";

import type { Route } from "./+types/rules";

export { action, loader } from "./rules.server";

/**
 * Opening or closing the editor panel leaves the list as it was; saving,
 * deleting or reordering (any submission bar a preview) reloads it.
 */
export function shouldRevalidate({
  formMethod,
  formData,
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod && formMethod !== "GET") {
    return formData?.get("intent") === "preview" ? false : defaultShouldRevalidate;
  }
  const withinRules = (url: URL) => url.pathname === "/rules" || url.pathname.startsWith("/rules/");
  if (withinRules(currentUrl) && withinRules(nextUrl)) return false;
  return defaultShouldRevalidate;
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Rules · Ledger" }];
}

const KIND_HELP: Record<RuleKind, string> = {
  commitment:
    "Bills and regular payments you can't easily cut. Checked first; a payment matching any of these is a commitment.",
  group:
    "Everything else is flexible spending, sorted into the first group that matches, top to bottom. Unmatched spending is “Other flexible”.",
  watch:
    "Things to keep an eye on. Checked separately, so a payment can be on the watch list and in a group.",
};

function Counts({ kind, rule, stats }: { kind: RuleKind; rule: RuleDefinition; stats: RuleStats }) {
  const shadowed = stats.matched - stats.counted;
  return (
    <div className="text-right text-xs">
      {rule.enabled ? (
        <Link
          className="font-semibold tabular-nums text-foreground hover:underline"
          to={`/transactions?range=12m&rule=${encodeURIComponent(rule.id)}`}
        >
          {formatPounds(stats.countedPence)}
        </Link>
      ) : (
        <span className="text-muted-foreground">Off</span>
      )}
      <p className="text-muted-foreground tabular-nums">
        {rule.enabled
          ? `${stats.counted} payment${stats.counted === 1 ? "" : "s"}`
          : `would match ${stats.matched}`}
      </p>
      {rule.enabled && kind !== "watch" && shadowed > 0 ? (
        <Link
          className="block text-muted-foreground tabular-nums hover:text-foreground hover:underline"
          preventScrollReset
          to={`/rules/${encodeURIComponent(rule.id)}#taken-earlier`}
        >
          +{shadowed} taken earlier
        </Link>
      ) : null}
    </div>
  );
}

function RuleRow({
  rule,
  stats,
  position,
  count,
}: {
  rule: RuleDefinition;
  stats: RuleStats;
  position: number;
  count: number;
}) {
  const ordered = rule.kind !== "watch";
  return (
    <li className="flex items-start gap-3 border-t border-border py-3 first:border-t-0">
      {ordered ? (
        <span className="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {position + 1}
        </span>
      ) : null}
      <div className={cn("min-w-0 flex-1", !rule.enabled && "opacity-60")}>
        <Link
          className="font-medium hover:underline"
          preventScrollReset
          to={`/rules/${encodeURIComponent(rule.id)}`}
        >
          {rule.name}
        </Link>
        <RuleSummary rule={rule} />
        {rule.monthlyTargetPence ? (
          <p className="text-xs text-muted-foreground">
            Target <span className="text-foreground">{formatPounds(rule.monthlyTargetPence)}</span>{" "}
            a month
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {ordered ? (
            <>
              <MoveButton direction="up" disabled={position === 0} id={rule.id} name={rule.name} />
              <MoveButton
                direction="down"
                disabled={position === count - 1}
                id={rule.id}
                name={rule.name}
              />
            </>
          ) : null}
          <Form method="post">
            <input name="id" type="hidden" value={rule.id} />
            <Button
              name="intent"
              size="sm"
              type="submit"
              value={rule.enabled ? "disable" : "enable"}
              variant="ghost"
            >
              {rule.enabled ? "Turn off" : "Turn on"}
            </Button>
          </Form>
          <Button asChild size="sm" variant="ghost">
            <Link preventScrollReset to={`/rules/${encodeURIComponent(rule.id)}`}>
              Edit
            </Link>
          </Button>
        </div>
      </div>
      <Counts kind={rule.kind} rule={rule} stats={stats} />
    </li>
  );
}

function MoveButton({
  id,
  name,
  direction,
  disabled,
}: {
  id: string;
  name: string;
  direction: "up" | "down";
  disabled: boolean;
}) {
  const Icon = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <Form method="post">
      <input name="id" type="hidden" value={id} />
      <Button
        aria-label={`Move ${name} ${direction}`}
        disabled={disabled}
        name="intent"
        size="sm"
        type="submit"
        value={direction}
        variant="ghost"
      >
        <Icon />
      </Button>
    </Form>
  );
}

export default function RulesPage({ loaderData, actionData }: Route.ComponentProps) {
  const { rules, range, overview } = loaderData;
  const editor = useOutlet();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Rules</h1>
        <p className="text-sm text-muted-foreground">
          How spending is sorted. Counts cover {monthLabel(range.from)} to {monthLabel(range.to)} (
          {overview.spendingRows} payments), both accounts.
        </p>
      </div>

      {actionData?.error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {actionData.error}
        </p>
      ) : null}

      {RULE_KINDS.map((kind) => {
        const list = rules.filter((rule) => rule.kind === kind);
        return (
          <section
            className="rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5"
            key={kind}
          >
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{RULE_KIND_LABELS[kind].title}</h2>
                <p className="text-xs text-muted-foreground">{KIND_HELP[kind]}</p>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link preventScrollReset to={`/rules/new?kind=${kind}`}>
                  <Plus /> Add
                </Link>
              </Button>
            </div>
            {list.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">No rules yet.</p>
            ) : (
              <ul>
                {list.map((rule, index) => (
                  <RuleRow
                    count={list.length}
                    key={rule.id}
                    position={index}
                    rule={rule}
                    stats={overview.stats[rule.id] ?? { matched: 0, counted: 0, countedPence: 0 }}
                  />
                ))}
                {kind === "group" ? (
                  <li className="flex items-start gap-3 border-t border-border py-3">
                    <span className="w-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{OTHER_FLEXIBLE}</p>
                      <p className="text-xs text-muted-foreground">
                        Flexible spending no group matched.
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <Link
                        className="font-semibold tabular-nums hover:underline"
                        to="/transactions?range=12m&rule=other"
                      >
                        {formatPounds(overview.otherFlexible.countedPence)}
                      </Link>
                      <p className="text-muted-foreground tabular-nums">
                        {overview.otherFlexible.counted} payments
                      </p>
                    </div>
                  </li>
                ) : null}
              </ul>
            )}
          </section>
        );
      })}
      {editor ? (
        <SidePanel closeTo="/rules" label="Rule editor">
          {editor}
        </SidePanel>
      ) : null}
    </div>
  );
}
