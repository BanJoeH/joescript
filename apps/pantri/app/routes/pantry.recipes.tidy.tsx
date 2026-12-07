import { BookOpen, Check, Loader2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useFetcher } from "react-router";

import { BackHeader } from "~/components/back-header";
import { Link } from "~/components/link";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { capitalizeFirst } from "~/lib/display-case";
import { pantryPath } from "~/lib/pantry-path";
import { RECIPE_BOOK_MAX_LENGTH, RECIPE_PAGE_MAX_LENGTH } from "~/lib/recipe-limits";
import type { NameSourceSuggestion } from "~/lib/recipe-source";
import { useRecipeTidyIds } from "~/lib/recipe-tidy-skips";

import type { Route } from "./+types/pantry.recipes.tidy";

export { action, loader } from "./pantry.recipes.tidy.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Tidy recipe names · Pantri" }];
}

type Candidate = { id: string; name: string; suggestion: NameSourceSuggestion };
type ConfirmData = { saved?: string; recipeId: string; error?: string };

export default function TidyRecipeNamesPage({ loaderData }: Route.ComponentProps) {
  const { pantryId, candidates, books } = loaderData;
  const skipped = useRecipeTidyIds(pantryId, "skipped");
  const shown = candidates.filter((candidate) => !skipped.ids.has(candidate.id));
  const skippedCount = candidates.length - shown.length;
  const datalistId = useId();
  // This pantry's books, plus the ones these names suggest, so the same book gets the same title.
  const bookOptions = [
    ...new Set([
      ...books,
      ...candidates.map((candidate) => candidate.suggestion.book).filter(Boolean),
    ]),
  ].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        back={{ to: pantryPath(pantryId, "recipes"), label: "Recipes" }}
        title="Tidy names"
      />

      <p className="text-sm text-muted-foreground">
        These names look like they include a cookbook and page. Check each one: confirm to move the
        cookbook and page into their own fields, or skip to leave the recipe as it is. Nothing
        changes until you confirm.
      </p>

      <datalist id={datalistId}>
        {bookOptions.map((book) => (
          <option key={book} value={book} />
        ))}
      </datalist>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm">
          <p className="font-medium">Nothing left to tidy.</p>
          <p className="mt-1 text-muted-foreground">
            <Link className="underline underline-offset-2" to={pantryPath(pantryId, "recipes")}>
              Back to recipes
            </Link>
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((candidate) => (
            <TidyRow
              booksListId={datalistId}
              candidate={candidate}
              key={candidate.id}
              onSkip={() => skipped.add([candidate.id])}
            />
          ))}
        </ul>
      )}

      {skippedCount > 0 ? (
        <p className="text-center text-sm text-muted-foreground">
          {skippedCount === 1 ? "1 recipe skipped." : `${skippedCount} recipes skipped.`}{" "}
          <button
            className="underline underline-offset-2 hover:text-foreground"
            onClick={skipped.clear}
            type="button"
          >
            Show again
          </button>
        </p>
      ) : null}
    </div>
  );
}

function TidyRow({
  candidate,
  booksListId,
  onSkip,
}: {
  candidate: Candidate;
  booksListId: string;
  onSkip: () => void;
}) {
  const fetcher = useFetcher<ConfirmData>();
  const { toast } = useToast();
  const formId = useId();
  const saving = fetcher.state !== "idle";
  const error = fetcher.data?.error;

  // Toast as soon as the save returns: the row unmounts once the list reloads without it.
  const toasted = useRef<ConfirmData | undefined>(undefined);
  useEffect(() => {
    const data = fetcher.data;
    if (!data?.saved || toasted.current === data) return;
    toasted.current = data;
    toast({ title: "Tidied", message: capitalizeFirst(data.saved) });
  }, [fetcher.data, toast]);

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <p className="mb-3 flex items-start gap-2 text-sm text-muted-foreground">
        <BookOpen aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">{capitalizeFirst(candidate.name)}</span>
      </p>
      <fetcher.Form className="flex flex-col gap-3" method="post">
        <input name="recipeId" type="hidden" value={candidate.id} />
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-name`}>Name</Label>
          <Input
            defaultValue={candidate.suggestion.name}
            id={`${formId}-name`}
            name="name"
            required
          />
        </div>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-book`}>Cookbook</Label>
            <Input
              autoComplete="off"
              defaultValue={candidate.suggestion.book}
              id={`${formId}-book`}
              list={booksListId}
              maxLength={RECIPE_BOOK_MAX_LENGTH}
              name="book"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-page`}>Page</Label>
            <Input
              autoComplete="off"
              defaultValue={candidate.suggestion.page}
              id={`${formId}-page`}
              inputMode="numeric"
              maxLength={RECIPE_PAGE_MAX_LENGTH}
              name="page"
            />
          </div>
        </div>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button disabled={saving} onClick={onSkip} type="button" variant="ghost">
            Skip
          </Button>
          <Button disabled={saving} type="submit">
            {saving ? <Loader2 className="animate-spin" /> : <Check />}
            Confirm
          </Button>
        </div>
      </fetcher.Form>
    </li>
  );
}
