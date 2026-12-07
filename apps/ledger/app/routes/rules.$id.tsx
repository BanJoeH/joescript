import { useEffect, useState } from "react";
import { Form, Link, useNavigation } from "react-router";

import { DeleteForm } from "~/components/delete-form";
import { RuleSummary } from "~/components/rules/rule-summary";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select } from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { formatCalendarDate } from "~/lib/dates";
import { formatPounds } from "~/lib/money";
import {
  MAX_RULE_NAME,
  RULE_KIND_LABELS,
  RULE_KINDS,
  type RuleFormErrors,
  takesTarget,
} from "~/services/rule-form";
import { PREVIEW_SHADOWED, type RulePreview } from "~/services/rule-preview";
import { MAX_PATTERN_LENGTH, type RuleKind } from "~/services/rules";

import type { Route } from "./+types/rules.$id";

export { action, loader } from "./rules.$id.server";

export function meta({ loaderData }: Route.MetaArgs) {
  const name = loaderData?.isNew ? "New rule" : (loaderData?.rule.name ?? "Rule");
  return [{ title: `${name} · Ledger` }];
}

function FieldError({ message, id }: { message?: string; id: string }) {
  if (!message) return null;
  return (
    <p className="text-xs text-destructive" id={id}>
      {message}
    </p>
  );
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * A pattern can be long, so it wraps over as many lines as it needs instead of
 * scrolling sideways. Enter still saves, as in a one-line field: a line break
 * would become part of the pattern.
 */
function PatternField({
  name,
  defaultValue,
  describedBy,
  invalid,
  placeholder,
}: {
  name: "pattern" | "excludePattern";
  defaultValue: string | null;
  describedBy: string | undefined;
  invalid: boolean;
  placeholder: string;
}) {
  return (
    <Textarea
      aria-describedby={describedBy}
      aria-invalid={invalid}
      autoCapitalize="off"
      autoComplete="off"
      className="min-h-10 resize-none font-mono [field-sizing:content] [overflow-wrap:anywhere]"
      defaultValue={defaultValue ?? ""}
      id={name}
      maxLength={MAX_PATTERN_LENGTH}
      name={name}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        // As a one-line field would: submit through the form's default button (Save).
        const form = event.currentTarget.form;
        form?.requestSubmit(form.querySelector<HTMLButtonElement>('button[type="submit"]'));
      }}
      placeholder={placeholder}
      rows={1}
      spellCheck={false}
    />
  );
}

/** Payments this rule matches that an earlier rule counts, and which rule. */
function TakenEarlier({ preview }: { preview: RulePreview }) {
  const total = preview.matched - preview.counted;
  return (
    <>
      <h3 className="mt-4 text-xs font-medium text-muted-foreground" id="taken-earlier">
        Taken by an earlier rule
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {plural(total, "payment")} this rule matches already {total === 1 ? "counts" : "count"}{" "}
        under {preview.shadowedBy.map((entry) => `${entry.label} (${entry.count})`).join(", ")}.
        Move this rule up to take them, or narrow it to leave them.
        {total > preview.shadowed.length ? ` Latest ${PREVIEW_SHADOWED} shown.` : null}
      </p>
      <ul className="mt-1">
        {preview.shadowed.map((entry) => (
          <li
            className="flex items-baseline justify-between gap-3 border-t border-border py-1.5 text-sm first:border-t-0"
            key={entry.id}
          >
            <span className="min-w-0">
              <span className="block truncate">{entry.payee}</span>
              <span className="block text-xs text-muted-foreground">
                {formatCalendarDate(entry.date)} ·{" "}
                <Link
                  className="text-foreground underline-offset-2 hover:underline"
                  preventScrollReset
                  to={`/rules/${encodeURIComponent(entry.ruleId)}`}
                >
                  {entry.label}
                </Link>
              </span>
            </span>
            <span className="tabular-nums">{formatPounds(entry.pence)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function PreviewPanel({ preview, kind }: { preview: RulePreview; kind: RuleKind }) {
  const ordered = kind !== "watch";
  return (
    <section
      aria-live="polite"
      className="rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5"
    >
      <h2 className="font-semibold">Last 12 months</h2>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {formatPounds(preview.countedPence)}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {plural(preview.counted, "payment")}
        </span>
      </p>
      {ordered && preview.matched > preview.counted ? (
        <p className="mt-1 text-xs text-muted-foreground">
          <a className="underline underline-offset-2 hover:text-foreground" href="#taken-earlier">
            {preview.matched - preview.counted} more taken by an earlier rule
          </a>
        </p>
      ) : null}
      {ordered && preview.takenFrom.length > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Without this rule they would count as{" "}
          {preview.takenFrom.map((entry) => `${entry.label} (${entry.count})`).join(", ")}.
        </p>
      ) : null}
      {preview.payees.length > 0 ? (
        <>
          <h3 className="mt-4 text-xs font-medium text-muted-foreground">Top payees</h3>
          <ul className="mt-1">
            {preview.payees.map((payee) => (
              <li
                className="flex items-baseline justify-between gap-3 border-t border-border py-1.5 text-sm first:border-t-0"
                key={payee.payee}
              >
                <span className="min-w-0 truncate">
                  {payee.payee}
                  <span className="ml-2 text-xs text-muted-foreground">
                    {plural(payee.count, "payment")}
                  </span>
                </span>
                <span className="tabular-nums">{formatPounds(payee.pence)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : preview.matched === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nothing matched.</p>
      ) : null}
      {ordered && preview.matched > preview.counted ? <TakenEarlier preview={preview} /> : null}
    </section>
  );
}

export default function RuleEditPage({ loaderData, actionData }: Route.ComponentProps) {
  const { isNew, id, categories } = loaderData;
  const values = actionData?.values ?? loaderData.rule;
  const errors: RuleFormErrors = actionData?.errors ?? {};
  const preview = actionData ? actionData.preview : loaderData.preview;
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const [kind, setKind] = useState<RuleKind>(values.kind);
  useEffect(() => setKind(values.kind), [values.kind]);
  const describedBy = (field: keyof RuleFormErrors) =>
    errors[field] ? `${field}-error` : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link className="hover:underline" preventScrollReset to="/rules">
            Rules
          </Link>{" "}
          / {isNew ? "New" : loaderData.rule.name}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {isNew ? `New ${RULE_KIND_LABELS[kind].singular.toLowerCase()}` : "Edit rule"}
        </h1>
        {!isNew ? <RuleSummary rule={loaderData.rule} /> : null}
      </div>

      <div className="flex flex-col gap-6">
        <Form
          className="flex flex-col gap-5 rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5"
          method="post"
          preventScrollReset
        >
          {errors.form ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {errors.form}
            </p>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              aria-describedby={describedBy("name")}
              aria-invalid={Boolean(errors.name)}
              defaultValue={values.name}
              id="name"
              maxLength={MAX_RULE_NAME}
              name="name"
              required
            />
            <FieldError id="name-error" message={errors.name} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="kind">Kind</Label>
            <Select
              id="kind"
              name="kind"
              onChange={(event) => setKind(event.target.value as RuleKind)}
              value={kind}
            >
              {RULE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {RULE_KIND_LABELS[kind].singular}
                </option>
              ))}
            </Select>
            <p className="text-xs text-muted-foreground">
              Changing the kind moves the rule to the end of that list.
            </p>
          </div>

          <fieldset aria-describedby={describedBy("categories")} className="space-y-2">
            <legend className="text-sm font-medium">Monzo categories</legend>
            <p className="text-xs text-muted-foreground">Payments in any ticked category match.</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {categories.map((category) => (
                <label className="flex items-center gap-2 py-1 text-sm" key={category}>
                  <input
                    className="size-4 accent-[var(--primary)]"
                    defaultChecked={values.categories.includes(category)}
                    name="categories"
                    type="checkbox"
                    value={category}
                  />
                  {category}
                </label>
              ))}
            </div>
            <FieldError id="categories-error" message={errors.categories} />
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="pattern">Or payee matches</Label>
            <PatternField
              describedBy={errors.pattern ? "pattern-error" : "pattern-help"}
              defaultValue={values.pattern}
              invalid={Boolean(errors.pattern)}
              name="pattern"
              placeholder="Deliveroo|Just Eat"
            />
            <p className="text-xs text-muted-foreground" id="pattern-help">
              A regular expression checked against the payee name. Use | for “or”, ^ for “starts
              with” and $ for “ends with”.
            </p>
            <FieldError id="pattern-error" message={errors.pattern} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="excludePattern">Except payees matching</Label>
            <PatternField
              describedBy={describedBy("excludePattern")}
              defaultValue={values.excludePattern}
              invalid={Boolean(errors.excludePattern)}
              name="excludePattern"
              placeholder="Optional"
            />
            <FieldError id="excludePattern-error" message={errors.excludePattern} />
          </div>

          {takesTarget(kind) ? (
            <div className="space-y-2">
              <Label htmlFor="monthlyTarget">Monthly target</Label>
              <div className="relative max-w-48">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
                  £
                </span>
                <Input
                  aria-describedby={
                    errors.monthlyTargetPence ? "monthlyTarget-error" : "monthlyTarget-help"
                  }
                  aria-invalid={Boolean(errors.monthlyTargetPence)}
                  className="pl-7 tabular-nums"
                  defaultValue={
                    values.monthlyTargetPence === null
                      ? ""
                      : String(values.monthlyTargetPence / 100)
                  }
                  id="monthlyTarget"
                  inputMode="decimal"
                  name="monthlyTarget"
                  placeholder="Optional"
                />
              </div>
              <p className="text-xs text-muted-foreground" id="monthlyTarget-help">
                The dashboard shows how this month is pacing against it.
              </p>
              <FieldError id="monthlyTarget-error" message={errors.monthlyTargetPence} />
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                className="size-4 accent-[var(--primary)]"
                defaultChecked={values.caseInsensitive}
                name="caseInsensitive"
                type="checkbox"
              />
              Ignore upper and lower case in patterns
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                className="size-4 accent-[var(--primary)]"
                defaultChecked={values.enabled}
                name="enabled"
                type="checkbox"
              />
              Rule is on
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} name="intent" type="submit" value="save">
              {isNew ? "Add rule" : "Save"}
            </Button>
            <Button disabled={busy} name="intent" type="submit" value="preview" variant="outline">
              Preview matches
            </Button>
            <Button asChild variant="ghost">
              <Link preventScrollReset to="/rules">
                Cancel
              </Link>
            </Button>
          </div>
        </Form>

        <div className="flex flex-col gap-4">
          {preview ? (
            <PreviewPanel kind={kind} preview={preview} />
          ) : (
            <p className="rounded-[20px] border border-dashed border-border p-4 text-sm text-muted-foreground">
              Use “Preview matches” to see what this rule would count before saving.
            </p>
          )}
          {!isNew ? (
            <DeleteForm
              className="self-start"
              confirmMessage={`Delete the rule “${loaderData.rule.name}”?`}
              hiddenFields={{ id }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
