import { Download } from "lucide-react";
import { Form } from "react-router";

import { Button } from "~/components/ui/button";

type ExportMenuProps = { range: string; account: string };

/**
 * "Export for AI": downloads a summary of this view to paste into any
 * assistant. Totals only unless payee names are ticked.
 */
export function ExportMenu({ range, account }: ExportMenuProps) {
  return (
    <details className="group relative">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Download aria-hidden size={16} />
        Export for AI
      </summary>
      <Form
        action="/export"
        className="absolute right-0 z-30 mt-2 flex w-72 flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-sm shadow-soft"
        method="get"
        reloadDocument
      >
        <input name="range" type="hidden" value={range} />
        <input name="account" type="hidden" value={account} />
        <p className="text-xs text-muted-foreground">
          A summary of this view to paste into an assistant. Totals only: no individual payments.
        </p>
        <fieldset className="flex gap-4">
          <legend className="sr-only">Format</legend>
          <label className="flex items-center gap-2">
            <input
              className="accent-[var(--primary)]"
              defaultChecked
              name="format"
              type="radio"
              value="md"
            />
            Markdown
          </label>
          <label className="flex items-center gap-2">
            <input className="accent-[var(--primary)]" name="format" type="radio" value="csv" />
            CSV
          </label>
        </fieldset>
        <label className="flex items-start gap-2">
          <input
            className="mt-0.5 accent-[var(--primary)]"
            name="payees"
            type="checkbox"
            value="1"
          />
          <span>
            Include top payee names
            <span className="block text-xs text-muted-foreground">
              Off by default. Names can identify people and places.
            </span>
          </span>
        </label>
        <Button className="self-start" size="sm" type="submit">
          Download
        </Button>
      </Form>
    </details>
  );
}
