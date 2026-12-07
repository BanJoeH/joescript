import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Link } from "react-router";

import { formatCalendarDate } from "~/lib/dates";
import { formatPence, formatPounds } from "~/lib/money";
import { cn } from "~/lib/utils";
import type { Cadence, RecurringPayment } from "~/services/recurring";

import type { Route } from "./+types/recurring";

export { loader } from "./recurring.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Recurring · Ledger" }];
}

const PER: Record<Cadence, string> = {
  weekly: "/wk",
  monthly: "/mo",
  quarterly: "/qtr",
  yearly: "/yr",
};
const CADENCE_LABEL: Record<Cadence, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

function transactionsLink(payment: RecurringPayment) {
  return `/transactions?${new URLSearchParams({ range: "all", q: payment.payee })}`;
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={cn(
        "rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

function PriceChangeBadge({ payment }: { payment: RecurringPayment }) {
  if (!payment.priceChange) return null;
  const up = payment.priceChange.to > payment.priceChange.from;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-semibold",
        up ? "text-[var(--delta-bad)]" : "text-[var(--delta-good)]",
      )}
    >
      <Icon aria-hidden size={13} strokeWidth={2.25} />
      {up ? "Price up" : "Price down"} from {formatPence(payment.priceChange.from)}
    </span>
  );
}

function PaymentRow({
  payment,
  accountNames,
}: {
  payment: RecurringPayment;
  accountNames: Map<string, string>;
}) {
  const accounts = payment.accountIds.map((id) => accountNames.get(id) ?? id).join(" + ");
  return (
    <li className="border-t border-border first:border-t-0">
      <Link
        className="-mx-2 flex items-start justify-between gap-3 rounded-xl px-2 py-3 hover:bg-muted/50"
        to={transactionsLink(payment)}
      >
        <div className="min-w-0">
          <p className="truncate font-medium">{payment.payee}</p>
          <p className="text-xs text-muted-foreground">
            {CADENCE_LABEL[payment.cadence]} · next {formatCalendarDate(payment.nextDate)} ·{" "}
            {accounts}
          </p>
          <p className="text-xs text-muted-foreground">
            {payment.label || payment.category}
            {payment.bucket === "commitment" ? " (commitment)" : ""}
          </p>
          <PriceChangeBadge payment={payment} />
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="font-semibold">
            {payment.variable ? "about " : ""}
            {formatPounds(payment.yearlyCost)}
            <span className="text-xs font-normal text-muted-foreground">/yr</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {formatPence(payment.amount)}
            {PER[payment.cadence]}
            {payment.variable ? ", varies" : ""}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default function RecurringPage({ loaderData }: Route.ComponentProps) {
  const { active, stopped, priceChanges, totals, accounts } = loaderData;
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const commitments = active.filter((payment) => payment.bucket === "commitment");
  const flexible = active.filter((payment) => payment.bucket === "flexible");

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Recurring payments</h1>
        <p className="text-sm text-muted-foreground">
          Subscriptions, direct debits and regular payments found in the last two years, both
          accounts. Worth a review now and then: switching or cancelling saves every month.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-xs text-muted-foreground">Recurring, per year</p>
          <p className="text-2xl font-semibold tabular-nums">{formatPounds(totals.yearly)}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatPounds(totals.yearly / 12)} a month · {active.length} payments
          </p>
        </Card>
        <Card>
          <p className="text-xs text-muted-foreground">Flexible ones</p>
          <p className="text-2xl font-semibold tabular-nums">
            {formatPounds(totals.yearly - totals.commitments)}
          </p>
          <p className="text-xs text-muted-foreground">
            {flexible.length} you could cancel or switch
          </p>
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <p className="text-xs text-muted-foreground">Price changes, last 6 months</p>
          <p className="text-2xl font-semibold tabular-nums">{priceChanges.length}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {priceChanges.length > 0
              ? `${formatPounds(priceChanges.reduce((sum, payment) => sum + payment.yearlyChange, 0))} a year more`
              : "None found"}
          </p>
        </Card>
      </div>

      {priceChanges.length > 0 ? (
        <Card>
          <h2 className="font-semibold">Price changes</h2>
          <p className="text-xs text-muted-foreground">
            Recent changes to a regular amount. A good prompt to check for a better deal.
          </p>
          <ul className="mt-2">
            {priceChanges.map((payment) => {
              const change = payment.priceChange;
              if (!change) return null;
              const up = change.to > change.from;
              const Icon = up ? ArrowUpRight : ArrowDownRight;
              return (
                <li className="border-t border-border first:border-t-0" key={payment.key}>
                  <Link
                    className="-mx-2 flex items-start justify-between gap-3 rounded-xl px-2 py-3 hover:bg-muted/50"
                    to={transactionsLink(payment)}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{payment.payee}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatPence(change.from)} → {formatPence(change.to)}
                        {PER[payment.cadence]} since {formatCalendarDate(change.since)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold tabular-nums",
                        up ? "text-[var(--delta-bad)]" : "text-[var(--delta-good)]",
                      )}
                    >
                      <Icon aria-hidden size={15} strokeWidth={2.25} />
                      {up ? "+" : "−"}
                      {formatPounds(Math.abs(payment.yearlyChange))}/yr
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {active.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            No recurring payments found yet. They appear once a payment has repeated a few times.
          </p>
        </Card>
      ) : null}

      {[
        {
          title: "Flexible",
          help: "Subscriptions and regular payments you could cancel, pause or switch.",
          list: flexible,
        },
        {
          title: "Commitments",
          help: "Matched by your commitment rules. Still worth comparing on price once a year.",
          list: commitments,
        },
      ].map((group) =>
        group.list.length > 0 ? (
          <Card key={group.title}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{group.title}</h2>
              <p className="text-sm font-semibold tabular-nums">
                {formatPounds(group.list.reduce((sum, payment) => sum + payment.yearlyCost, 0))}
                <span className="text-xs font-normal text-muted-foreground">/yr</span>
              </p>
            </div>
            <p className="text-xs text-muted-foreground">{group.help}</p>
            <ul className="mt-2">
              {group.list.map((payment) => (
                <PaymentRow accountNames={accountNames} key={payment.key} payment={payment} />
              ))}
            </ul>
          </Card>
        ) : null,
      )}

      {stopped.length > 0 ? (
        <Card>
          <details>
            <summary className="cursor-pointer font-semibold">
              Looks stopped ({stopped.length})
            </summary>
            <p className="mt-1 text-xs text-muted-foreground">
              Used to repeat but the last payment is overdue. Handy for checking a cancellation went
              through.
            </p>
            <ul className="mt-2">
              {stopped.map((payment) => (
                <li className="border-t border-border first:border-t-0" key={payment.key}>
                  <Link
                    className="-mx-2 flex items-start justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-muted/50"
                    to={transactionsLink(payment)}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{payment.payee}</p>
                      <p className="text-xs text-muted-foreground">
                        {CADENCE_LABEL[payment.cadence]} · last paid{" "}
                        {formatCalendarDate(payment.lastDate)}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      {formatPence(payment.amount)}
                      {PER[payment.cadence]}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Found automatically from how often and how regularly you pay each payee, so it can miss or
        misread some. Yearly costs use the latest amount, or the recent average where it varies.
      </p>
    </div>
  );
}
