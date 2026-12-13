import { ChevronDown, ChevronUp, Link2, Loader2, Plus, Trash2 } from "lucide-react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Await, Form, useNavigation } from "react-router";

import { IngredientEditorRow } from "~/components/recipes/ingredient-editor-row";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { isImportableLink } from "~/lib/importable-link";
import { ingredientsFromPaste, stepsFromPaste } from "~/lib/paste-list";
import {
  clearRecipeDraft,
  parseRecipeDraft,
  type RecipeFormValues,
  readRecipeDraftRaw,
  recipeValuesFingerprint,
  saveRecipeDraft,
  subscribeRecipeDrafts,
} from "~/lib/recipe-draft";
import { RECIPE_BOOK_MAX_LENGTH, RECIPE_PAGE_MAX_LENGTH } from "~/lib/recipe-limits";
import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";

type IngredientRow = RecipeIngredient & { key: string };
type StepRow = RecipeStep & { key: string };

export type RecipeFormDefaultValues = RecipeFormValues;

export const emptyRecipeFormDefaultValues: RecipeFormDefaultValues = {
  name: "",
  description: "",
  link: "",
  book: "",
  page: "",
  servings: "",
  ingredients: [],
  steps: [],
};

function emptyIngredientRow(key = crypto.randomUUID()): IngredientRow {
  return { key, name: "", amount: null, unit: null, notes: "" };
}

function toIngredientRows(ingredients: RecipeIngredient[]): IngredientRow[] {
  if (ingredients.length === 0) return [emptyIngredientRow()];
  return ingredients.map((ingredient) => ({ ...ingredient, key: crypto.randomUUID() }));
}

function toStepRows(steps: RecipeStep[]): StepRow[] {
  // Always one box to type or paste the method into; blank steps aren't saved.
  if (steps.length === 0) return [{ key: crypto.randomUUID(), order: 0, text: "" }];
  return steps.map((step) => ({ ...step, key: crypto.randomUUID() }));
}

type RecipeFormProps = {
  defaultValues: RecipeFormDefaultValues;
  submitLabel: string;
  error?: string;
  /** Cookbook titles already used in this pantry, suggested in the Cookbook field. */
  /** Cookbook titles to suggest; may still be on its way (streamed from the loader). */
  books?: string[] | Promise<string[]>;
  /** Where to post the Link field to read the recipe from it (new recipes only). */
  importLinkAction?: string;
  /**
   * Keeps unsaved work on this device under this key, so it survives the tab
   * being closed or reloaded (Android drops background tabs), until it's saved.
   */
  draftKey?: string;
  /** Shows "Draw a chart after saving" (pantri-dev only, while charts are behind a flag). */
  chartToggle?: boolean;
};

export function RecipeForm({ defaultValues, draftKey, ...props }: RecipeFormProps) {
  const [values, setValues] = useState(defaultValues);
  const [formVersion, setFormVersion] = useState(0);
  // True once this page owns the stored draft: after Restore or Discard, or once
  // it saves typing with no older draft waiting. Only an older draft is offered.
  const [settled, setSettled] = useState(false);
  // The edit page builds a fresh object each render; read the latest without re-running.
  const defaultValuesRef = useRef(defaultValues);
  defaultValuesRef.current = defaultValues;
  const onScreenRef = useRef(defaultValues);

  // The server can't see this device's storage: it renders no offer, and the
  // browser shows one once hydrated if a draft is waiting.
  const storedDraft = useSyncExternalStore(
    subscribeRecipeDrafts,
    () => (draftKey ? readRecipeDraftRaw(draftKey) : null),
    () => null,
  );
  const draft = useMemo(
    () => parseRecipeDraft(storedDraft, defaultValues),
    [storedDraft, defaultValues],
  );
  // Offered until it's restored or discarded. Typing meanwhile doesn't replace it.
  const offer =
    draft && !settled && recipeValuesFingerprint(draft.values) !== recipeValuesFingerprint(values)
      ? draft
      : null;

  // Submitting clears the draft. A save that fails leaves the form on screen,
  // so keep it again.
  useEffect(() => {
    if (props.error && draftKey) {
      saveRecipeDraft(draftKey, defaultValuesRef.current, onScreenRef.current);
    }
  }, [props.error, draftKey]);

  function restoreDraft() {
    if (!offer) return;
    setSettled(true);
    onScreenRef.current = offer.values;
    setValues(offer.values);
    setFormVersion((version) => version + 1);
  }

  function discardDraft() {
    setSettled(true);
    if (!draftKey) return;
    clearRecipeDraft(draftKey);
    // Keep anything typed while the offer was showing in its place.
    saveRecipeDraft(draftKey, defaultValuesRef.current, onScreenRef.current);
  }

  return (
    <RecipeFormFields
      {...props}
      defaultValues={values}
      key={formVersion}
      notice={
        offer ? (
          <div
            className="flex flex-col gap-2 rounded-md border border-primary/30 bg-card px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <p>You have unsaved changes from {formatDraftAge(offer.savedAt)}.</p>
            <div className="flex shrink-0 gap-2">
              <Button onClick={restoreDraft} size="sm" type="button">
                Restore
              </Button>
              <Button onClick={discardDraft} size="sm" type="button" variant="ghost">
                Discard
              </Button>
            </div>
          </div>
        ) : null
      }
      onSubmit={() => {
        if (draftKey) clearRecipeDraft(draftKey);
      }}
      onValuesChange={(next) => {
        onScreenRef.current = next;
        // Leave a waiting draft alone until it's restored or discarded.
        if (!draftKey || offer) return;
        if (!settled) setSettled(true);
        saveRecipeDraft(draftKey, defaultValuesRef.current, next);
      }}
    />
  );
}

function formatDraftAge(savedAt: number): string {
  const minutes = Math.round((Date.now() - savedAt) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function RecipeFormFields({
  defaultValues,
  submitLabel,
  error,
  importLinkAction,
  books = [],
  chartToggle = false,
  notice,
  onSubmit,
  onValuesChange,
}: Omit<RecipeFormProps, "draftKey"> & {
  notice?: ReactNode;
  onSubmit?: () => void;
  onValuesChange?: (values: RecipeFormValues) => void;
}) {
  const [ingredients, setIngredients] = useState<IngredientRow[]>(() =>
    toIngredientRows(defaultValues.ingredients),
  );
  const [steps, setSteps] = useState<StepRow[]>(() => toStepRows(defaultValues.steps));
  const [focusIngredientKey, setFocusIngredientKey] = useState<string | null>(null);
  const formId = useId();
  const navigation = useNavigation();
  const posting =
    navigation.state === "submitting" && navigation.formMethod?.toLowerCase() === "post";
  const importing = posting && navigation.formData?.get("intent") === "extract-url";
  const saving = posting && !importing;
  const [link, setLink] = useState(defaultValues.link);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  /** Tell the parent what the form holds now; called from the handlers that change it. */
  function reportValues(rows = { ingredients, steps }) {
    const form = formRef.current;
    if (!form || !onValuesChange) return;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "");
    onValuesChange({
      name: text("name"),
      description: text("description"),
      link: text("link"),
      book: text("book"),
      page: text("page"),
      servings: text("servings"),
      ingredients: rows.ingredients.map(({ key: _key, ...ingredient }) => ingredient),
      steps: rows.steps.map((row, order) => ({ order, text: row.text })),
    });
  }

  function changeIngredients(update: (rows: IngredientRow[]) => IngredientRow[]) {
    const next = update(ingredients);
    setIngredients(next);
    reportValues({ ingredients: next, steps });
  }

  function changeSteps(update: (rows: StepRow[]) => StepRow[]) {
    const next = update(steps);
    setSteps(next);
    reportValues({ ingredients, steps: next });
  }

  // The save bar is at the bottom; bring a save error into view so it isn't missed.
  useEffect(() => {
    if (!error) return;
    errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  function updateIngredient(key: string, patch: Partial<RecipeIngredient>) {
    changeIngredients((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addIngredient(afterKey?: string) {
    const key = crypto.randomUUID();
    changeIngredients((rows) => {
      const row = emptyIngredientRow(key);
      if (!afterKey) return [...rows, row];
      const index = rows.findIndex((candidate) => candidate.key === afterKey);
      if (index === -1) return [...rows, row];
      const next = [...rows];
      next.splice(index + 1, 0, row);
      return next;
    });
    setFocusIngredientKey(key);
  }

  function removeIngredient(key: string) {
    changeIngredients((rows) => {
      const next = rows.filter((row) => row.key !== key);
      return next.length === 0 ? [emptyIngredientRow()] : next;
    });
  }

  function onIngredientKeyDown(event: KeyboardEvent<HTMLInputElement>, key: string) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addIngredient(key);
  }

  const [pasteNote, setPasteNote] = useState<{
    section: "ingredients" | "steps";
    text: string;
  } | null>(null);
  useEffect(() => {
    if (!pasteNote) return;
    const timer = window.setTimeout(() => setPasteNote(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pasteNote]);

  /** Pasting several lines into an ingredient adds one row per line. */
  function onIngredientPaste(event: ClipboardEvent<HTMLDivElement>, key: string) {
    const pasted = ingredientsFromPaste(event.clipboardData.getData("text"));
    if (!pasted) return;
    event.preventDefault();
    changeIngredients((rows) => {
      const index = rows.findIndex((row) => row.key === key);
      const current = rows[index];
      const added = pasted.map((ingredient) => ({
        ...ingredient,
        notes: ingredient.notes ?? "",
        key: crypto.randomUUID(),
      }));
      if (!current) return [...rows, ...added];
      // Fill the row pasted into when it's still empty, otherwise add below it.
      const empty = !current.name.trim() && current.amount == null && !current.unit;
      const next = [...rows];
      next.splice(empty ? index : index + 1, empty ? 1 : 0, ...added);
      return next;
    });
    setPasteNote({ section: "ingredients", text: `Added ${pasted.length} ingredients` });
  }

  /** Pasting several steps into a step adds one step each. */
  function onStepPaste(event: ClipboardEvent<HTMLTextAreaElement>, key: string) {
    const pasted = stepsFromPaste(event.clipboardData.getData("text"));
    if (!pasted) return;
    event.preventDefault();
    changeSteps((rows) => {
      const index = rows.findIndex((row) => row.key === key);
      const current = rows[index];
      const added = pasted.map((text) => ({ key: crypto.randomUUID(), order: 0, text }));
      if (!current) return [...rows, ...added];
      const empty = !current.text.trim();
      const next = [...rows];
      next.splice(empty ? index : index + 1, empty ? 1 : 0, ...added);
      return next;
    });
    setPasteNote({ section: "steps", text: `Added ${pasted.length} steps` });
  }

  function updateStep(key: string, text: string) {
    changeSteps((rows) => rows.map((row) => (row.key === key ? { ...row, text } : row)));
  }

  function addStep() {
    changeSteps((rows) => [...rows, { key: crypto.randomUUID(), order: rows.length, text: "" }]);
  }

  function removeStep(key: string) {
    changeSteps((rows) => {
      const next = rows.filter((row) => row.key !== key);
      return next.length === 0 ? toStepRows([]) : next;
    });
  }

  function moveStep(key: string, direction: -1 | 1) {
    changeSteps((rows) => {
      const index = rows.findIndex((row) => row.key === key);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= rows.length) return rows;
      const next = [...rows];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const cleanIngredients: RecipeIngredient[] = ingredients
    .filter((row) => row.name.trim().length > 0)
    .map(({ key: _key, notes, ...rest }) => {
      const trimmedNotes = notes?.trim();
      return trimmedNotes ? { ...rest, notes: trimmedNotes } : rest;
    });

  // Only while nothing has been typed below, so importing can't throw work away.
  const offerImport =
    Boolean(importLinkAction) &&
    isImportableLink(link) &&
    cleanIngredients.length === 0 &&
    steps.every((row) => row.text.trim().length === 0);

  const cleanSteps: RecipeStep[] = steps
    .filter((row) => row.text.trim().length > 0)
    .map((row, order) => ({ order, text: row.text }));

  return (
    <Form
      className="flex flex-col gap-6"
      method="post"
      onInput={() => reportValues()}
      onSubmit={() => onSubmit?.()}
      ref={formRef}
    >
      {notice}
      {error ? (
        <p
          className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-destructive"
          ref={errorRef}
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${formId}-name`}>Name</Label>
            <Input
              defaultValue={defaultValues.name}
              id={`${formId}-name`}
              name="name"
              placeholder="Chicken curry"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-description`}>Description (optional)</Label>
            <Textarea
              defaultValue={defaultValues.description}
              id={`${formId}-description`}
              name="description"
              placeholder="A quick weeknight curry with spinach and chickpeas."
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${formId}-link`}>Link (optional)</Label>
              <Input
                defaultValue={defaultValues.link}
                id={`${formId}-link`}
                name="link"
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://..."
                type="url"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${formId}-servings`}>Servings (optional)</Label>
              <Input
                defaultValue={defaultValues.servings}
                id={`${formId}-servings`}
                inputMode="numeric"
                min={1}
                name="servings"
                placeholder="4"
                type="number"
              />
            </div>
          </div>
          <div className="grid grid-cols-[1fr_6rem] gap-4">
            <div className="space-y-2">
              <Label htmlFor={`${formId}-book`}>Cookbook (optional)</Label>
              <Input
                autoComplete="off"
                defaultValue={defaultValues.book}
                id={`${formId}-book`}
                list={`${formId}-books`}
                maxLength={RECIPE_BOOK_MAX_LENGTH}
                name="book"
                placeholder="Ottolenghi Simple"
              />
              {/* Suggestions are a nicety: the field works before (or without) them. */}
              <Suspense fallback={null}>
                <Await errorElement={null} resolve={books}>
                  {(titles) => (
                    <datalist id={`${formId}-books`}>
                      {titles.map((book) => (
                        <option key={book} value={book} />
                      ))}
                    </datalist>
                  )}
                </Await>
              </Suspense>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${formId}-page`}>Page</Label>
              <Input
                autoComplete="off"
                defaultValue={defaultValues.page}
                id={`${formId}-page`}
                inputMode="numeric"
                maxLength={RECIPE_PAGE_MAX_LENGTH}
                name="page"
                placeholder="97"
              />
            </div>
          </div>
          {offerImport ? (
            <div className="flex flex-col gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p>Read the ingredients and steps from this link?</p>
              <Button
                className="shrink-0"
                disabled={posting}
                formAction={importLinkAction}
                formNoValidate
                name="intent"
                size="sm"
                type="submit"
                value="extract-url"
              >
                {importing ? <Loader2 className="animate-spin" /> : <Link2 />}
                {importing ? "Reading…" : "Import from link"}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ingredients</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            {ingredients.map((row) => (
              <IngredientEditorRow
                amount={row.amount}
                autoFocusQuantity={row.key === focusIngredientKey}
                key={row.key}
                name={row.name}
                nameId={`${formId}-ingredient-${row.key}-name`}
                notes={row.notes ?? ""}
                onKeyDown={(event) => onIngredientKeyDown(event, row.key)}
                onPaste={(event) => onIngredientPaste(event, row.key)}
                onNameChange={(name) => updateIngredient(row.key, { name })}
                onNotesChange={(notes) => updateIngredient(row.key, { notes })}
                onQuantityChange={({ amount, unit }) => updateIngredient(row.key, { amount, unit })}
                onRemove={() => removeIngredient(row.key)}
                quantityId={`${formId}-ingredient-${row.key}-quantity`}
                unit={row.unit}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button onClick={() => addIngredient()} size="sm" type="button" variant="outline">
              <Plus className="size-4" /> Add ingredient
            </Button>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {pasteNote?.section === "ingredients"
                ? pasteNote.text
                : "Tip: paste a whole list to add it in one go."}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Steps</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {steps.length === 0 ? (
            <p className="text-sm text-muted-foreground">No steps.</p>
          ) : (
            <div className="space-y-2">
              {steps.map((row, index) => (
                <div className="flex items-start gap-2" key={row.key}>
                  <div className="mt-2 flex flex-col text-muted-foreground">
                    <button
                      aria-label="Move step up"
                      className="disabled:opacity-30"
                      disabled={index === 0}
                      onClick={() => moveStep(row.key, -1)}
                      type="button"
                    >
                      <ChevronUp className="size-4" />
                    </button>
                    <button
                      aria-label="Move step down"
                      className="disabled:opacity-30"
                      disabled={index === steps.length - 1}
                      onClick={() => moveStep(row.key, 1)}
                      type="button"
                    >
                      <ChevronDown className="size-4" />
                    </button>
                  </div>
                  <span className="mt-2 w-5 shrink-0 text-sm font-medium text-muted-foreground">
                    {index + 1}.
                  </span>
                  <Textarea
                    aria-label={`Step ${index + 1}`}
                    onChange={(event) => updateStep(row.key, event.target.value)}
                    onPaste={(event) => onStepPaste(event, row.key)}
                    placeholder={index === 0 ? "Heat the oil in a large pan…" : "Next step"}
                    rows={2}
                    value={row.text}
                  />
                  <Button
                    aria-label="Remove step"
                    onClick={() => removeStep(row.key)}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button onClick={addStep} size="sm" type="button" variant="outline">
              <Plus className="size-4" /> Add step
            </Button>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {pasteNote?.section === "steps"
                ? pasteNote.text
                : "Tip: paste the whole method to add every step."}
            </p>
          </div>
        </CardContent>
      </Card>

      {chartToggle ? (
        <label className="flex cursor-pointer items-start gap-2 text-sm text-muted-foreground">
          <input
            className="mt-0.5 size-4 shrink-0 accent-primary"
            defaultChecked
            name="drawChart"
            type="checkbox"
            value="1"
          />
          <span>
            Draw the recipe chart after saving, so it's ready when you switch to Chart (dev only).
          </span>
        </label>
      ) : null}

      <input name="ingredientsJson" type="hidden" value={JSON.stringify(cleanIngredients)} />
      <input name="stepsJson" type="hidden" value={JSON.stringify(cleanSteps)} />

      {/* Always in reach: on a phone Save floats just above the dock, with the form
          scrolling behind both; on desktop it's a bar pinned to the bottom. */}
      <div className="pointer-events-none sticky bottom-[calc(var(--fixed-bottom-bar,0px)+0.75rem)] z-20 -mx-1 px-1 md:pointer-events-auto md:bottom-0 md:border-t md:border-border md:bg-background md:py-3">
        <Button
          className="pointer-events-auto h-11 w-full shadow-[0_12px_32px_rgba(0,0,0,0.45)] sm:w-auto md:shadow-none"
          disabled={posting}
          type="submit"
        >
          {saving ? "Saving…" : submitLabel}
        </Button>
      </div>
    </Form>
  );
}
