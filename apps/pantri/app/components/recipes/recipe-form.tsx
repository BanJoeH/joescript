import { ChevronDown, ChevronUp, Link2, Loader2, Plus, Trash2 } from "lucide-react";
import { type ClipboardEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Form, useNavigation } from "react-router";

import { IngredientEditorRow } from "~/components/recipes/ingredient-editor-row";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { isImportableLink } from "~/lib/importable-link";
import { ingredientsFromPaste, stepsFromPaste } from "~/lib/paste-list";
import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";

type IngredientRow = RecipeIngredient & { key: string };
type StepRow = RecipeStep & { key: string };

export type RecipeFormDefaultValues = {
  name: string;
  description: string;
  link: string;
  servings: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
};

export const emptyRecipeFormDefaultValues: RecipeFormDefaultValues = {
  name: "",
  description: "",
  link: "",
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

export function RecipeForm({
  defaultValues,
  submitLabel,
  error,
  importLinkAction,
}: {
  defaultValues: RecipeFormDefaultValues;
  submitLabel: string;
  error?: string;
  /** Where to post the Link field to read the recipe from it (new recipes only). */
  importLinkAction?: string;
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

  // The save bar is at the bottom; bring a save error into view so it isn't missed.
  useEffect(() => {
    if (!error) return;
    errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  function updateIngredient(key: string, patch: Partial<RecipeIngredient>) {
    setIngredients((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addIngredient(afterKey?: string) {
    const key = crypto.randomUUID();
    setIngredients((rows) => {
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
    setIngredients((rows) => {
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
    setIngredients((rows) => {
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
    setSteps((rows) => {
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
    setSteps((rows) => rows.map((row) => (row.key === key ? { ...row, text } : row)));
  }

  function addStep() {
    setSteps((rows) => [...rows, { key: crypto.randomUUID(), order: rows.length, text: "" }]);
  }

  function removeStep(key: string) {
    setSteps((rows) => {
      const next = rows.filter((row) => row.key !== key);
      return next.length === 0 ? toStepRows([]) : next;
    });
  }

  function moveStep(key: string, direction: -1 | 1) {
    setSteps((rows) => {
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
    <Form className="flex flex-col gap-6" method="post">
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

      <input name="ingredientsJson" type="hidden" value={JSON.stringify(cleanIngredients)} />
      <input name="stepsJson" type="hidden" value={JSON.stringify(cleanSteps)} />

      {/* Pinned to the bottom of the page, so Save is always in reach on a phone. */}
      <div className="sticky bottom-0 z-20 -mx-1 border-t border-border bg-background px-1 py-3">
        <Button className="h-11 w-full sm:w-auto" disabled={posting} type="submit">
          {saving ? "Saving…" : submitLabel}
        </Button>
      </div>
    </Form>
  );
}
