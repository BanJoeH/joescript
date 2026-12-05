import {
  ALargeSmall,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import {
  type AnimationEvent,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { useFetcher } from "react-router";
import type { Swiper as SwiperClass } from "swiper";
import { Swiper, SwiperSlide } from "swiper/react";

import { type ConfirmFormProps, ConfirmSheet } from "~/components/confirm-sheet";
import { KeepScreenOnToggle } from "~/components/keep-screen-on-toggle";
import { IngredientEditorRow } from "~/components/recipes/ingredient-editor-row";
import { useFetcherSuccessToast, useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { useCookFocus } from "~/lib/cook-focus";
import {
  COOK_INGREDIENT_TEXT_CLASS,
  COOK_STEP_TEXT_CLASS,
  type CookTextSize,
  useCookTextSize,
} from "~/lib/cook-preferences";
import { capitalizeFirst } from "~/lib/display-case";
import { linkStepIngredients } from "~/lib/link-step-ingredients";
import {
  RECIPE_SCALES,
  type RecipeScale,
  scaleIngredients,
  scaleLabel,
  stepRecipeScale,
} from "~/lib/recipe-scale";
import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";
import { formatAmount, formatIngredientLabel } from "~/lib/units";
import { useIsDesktop } from "~/lib/use-media-query";
import { cn } from "~/lib/utils";
import type { RecipeRecord } from "~/services/recipes.service";

type IngredientRow = RecipeIngredient & { key: string };
type StepRow = RecipeStep & { key: string };
type SheetMotion = "enter" | "exit" | "idle";

type CookViewActionData = {
  error?: string;
  saved?: true;
  shoppingCopyCount?: number;
  synced?: number;
};

function shoppingCopyDescription(count: number) {
  return count === 1
    ? "Also update 1 shopping list copy of this recipe?"
    : `Also update ${count} shopping list copies of this recipe?`;
}

function toIngredientRows(ingredients: RecipeIngredient[]): IngredientRow[] {
  return ingredients.map((ingredient) => ({ ...ingredient, key: crypto.randomUUID() }));
}

function toStepRows(steps: RecipeStep[]): StepRow[] {
  return steps.map((step) => ({ ...step, key: crypto.randomUUID() }));
}

function IngredientsPeekSheet({
  open,
  onOpenChange,
  ingredients,
  textSize,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ingredients: RecipeIngredient[];
  textSize: CookTextSize;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [motion, setMotion] = useState<SheetMotion>("idle");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setMotion("enter");
      if (!dialog.open) dialog.showModal();
      return;
    }

    setMotion((current) => (dialog.open && current !== "exit" ? "exit" : current));
  }, [open]);

  function requestClose() {
    if (motion !== "exit") onOpenChange(false);
  }

  function handlePanelAnimationEnd(event: AnimationEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || motion !== "exit") return;
    dialogRef.current?.close();
    setMotion("idle");
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click dismiss; Escape via onCancel
    <dialog
      aria-label="Ingredients"
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 m-0 mt-auto w-full max-w-lg overflow-visible bg-transparent p-0",
        "sm:inset-0 sm:m-auto sm:h-fit",
      )}
      data-motion={motion}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
      onClose={() => onOpenChange(false)}
      ref={dialogRef}
    >
      <div
        className={cn(
          "max-h-[75dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-card p-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-card-foreground shadow-lg sm:rounded-2xl sm:border",
          motion === "enter" && "animate-in fade-in slide-in-from-bottom duration-300",
          motion === "exit" && "animate-out fade-out slide-out-to-bottom duration-200",
        )}
        onAnimationEnd={handlePanelAnimationEnd}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-[0.06em]">Ingredients</h2>
          <Button
            aria-label="Close ingredients"
            className="size-8"
            onClick={requestClose}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="mt-4">
          <CookIngredientsList ingredients={ingredients} textSize={textSize} />
        </div>

        <Button className="mt-6 w-full" onClick={requestClose} type="button" variant="outline">
          Done
        </Button>
      </div>
    </dialog>
  );
}

function IngredientEditor({
  ingredients,
  onChange,
  onAdd,
  onRemove,
  focusQuantityKey,
}: {
  ingredients: IngredientRow[];
  onChange: (key: string, patch: Partial<RecipeIngredient>) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
  focusQuantityKey?: string | null;
}) {
  return (
    <div className="space-y-2">
      {ingredients.map((row) => (
        <IngredientEditorRow
          amount={row.amount}
          autoFocusQuantity={row.key === focusQuantityKey}
          key={row.key}
          name={row.name}
          notes={row.notes ?? ""}
          onNameChange={(name) => onChange(row.key, { name })}
          onNotesChange={(notes) => onChange(row.key, { notes })}
          onQuantityChange={({ amount, unit }) => onChange(row.key, { amount, unit })}
          onRemove={() => onRemove(row.key)}
          unit={row.unit}
        />
      ))}
      <Button onClick={onAdd} size="sm" type="button" variant="outline">
        <Plus className="size-4" /> Add ingredient
      </Button>
    </div>
  );
}

function useClientReady() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function CookIngredientsList({
  ingredients,
  textSize,
}: {
  ingredients: RecipeIngredient[];
  textSize: CookTextSize;
}) {
  if (ingredients.length === 0) {
    return <p className="text-sm text-muted-foreground">No ingredients.</p>;
  }

  return (
    <ul className="space-y-2.5">
      {ingredients.map((ingredient) => (
        <li
          className={cn("leading-relaxed", COOK_INGREDIENT_TEXT_CLASS[textSize])}
          key={[
            ingredient.name,
            ingredient.amount ?? "",
            ingredient.unit ?? "",
            ingredient.notes ?? "",
          ].join("|")}
        >
          {capitalizeFirst(formatIngredientLabel(ingredient))}
        </li>
      ))}
    </ul>
  );
}

function IngredientQuantityTooltip({
  anchor,
  label,
  onClose,
}: {
  anchor: HTMLElement;
  label: string;
  onClose: () => void;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    function updatePosition() {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;

      const rect = anchor.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();
      const gap = 8;
      const padding = 12;

      let top = rect.top - tipRect.height - gap;
      if (top < padding) {
        top = rect.bottom + gap;
      }

      let left = rect.left + rect.width / 2 - tipRect.width / 2;
      left = Math.min(Math.max(left, padding), window.innerWidth - tipRect.width - padding);

      setPosition({ top, left });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchor]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (anchor.contains(target) || tooltipRef.current?.contains(target)) return;
      onClose();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchor, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="pointer-events-auto fixed z-50 max-w-[min(18rem,calc(100vw-1.5rem))] rounded-md border border-border bg-card px-3 py-2 text-sm leading-snug text-card-foreground shadow-lg"
      id="ingredient-quantity-tooltip"
      ref={tooltipRef}
      role="tooltip"
      style={{
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        visibility: position ? "visible" : "hidden",
      }}
    >
      {capitalizeFirst(label)}
    </div>,
    document.body,
  );
}

function CookStepText({
  step,
  ingredients,
  textSize,
}: {
  step: RecipeStep | undefined;
  ingredients: RecipeIngredient[];
  textSize: CookTextSize;
}) {
  const [active, setActive] = useState<{
    ingredientIndex: number;
    key: string;
    anchor: HTMLElement;
  } | null>(null);
  const stepText = step?.text;

  useEffect(() => {
    void stepText;
    setActive(null);
  }, [stepText]);

  if (!step) {
    return <p className="text-sm text-muted-foreground">No steps.</p>;
  }

  const segments = linkStepIngredients(step.text, ingredients);
  const activeIngredient = active ? ingredients[active.ingredientIndex] : null;
  let segmentOffset = 0;

  return (
    <div>
      <div className={cn("leading-relaxed whitespace-pre-wrap", COOK_STEP_TEXT_CLASS[textSize])}>
        {segments.map((segment) => {
          const key = `${segment.type}-${segmentOffset}-${segment.text.length}`;
          segmentOffset += segment.text.length;

          if (segment.type === "text") {
            return <span key={key}>{segment.text}</span>;
          }

          const isActive = active?.key === key;
          return (
            <button
              aria-describedby={isActive ? "ingredient-quantity-tooltip" : undefined}
              aria-expanded={isActive}
              aria-label={`Show quantity for ${segment.text}`}
              className={cn(
                "step-ingredient -mx-0.5 rounded-[3px] box-decoration-clone px-0.5 font-medium",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
              key={key}
              onClick={(event) => {
                const anchor = event.currentTarget;
                setActive((current) =>
                  current?.key === key
                    ? null
                    : { ingredientIndex: segment.ingredientIndex, key, anchor },
                );
              }}
              type="button"
            >
              {segment.text}
            </button>
          );
        })}
      </div>

      {active && activeIngredient ? (
        <IngredientQuantityTooltip
          anchor={active.anchor}
          label={formatIngredientLabel(activeIngredient)}
          onClose={() => setActive(null)}
        />
      ) : null}
    </div>
  );
}

/** Minimal recipe shape needed to cook through ingredients and steps. */
export type CookViewRecipe = Pick<
  RecipeRecord,
  "id" | "name" | "description" | "link" | "servings" | "ingredients" | "steps"
>;

type CookTab = "ingredients" | "steps" | "original";

const TAB_LABELS: Record<CookTab, string> = {
  ingredients: "Ingredients",
  steps: "Steps",
  original: "Original",
};

/** Segmented tabs; arrow keys, Home and End move between them. */
function CookTabs({
  tabs,
  active,
  onChange,
  idPrefix,
}: {
  tabs: CookTab[];
  active: CookTab;
  onChange: (tab: CookTab) => void;
  idPrefix: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const index = tabs.indexOf(active);
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next == null) return;
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) return;
    onChange(tab);
    listRef.current
      ?.querySelector<HTMLElement>(`#${CSS.escape(`${idPrefix}-tab-${tab}`)}`)
      ?.focus();
  }

  return (
    <div
      aria-label="Recipe sections"
      className="flex rounded-xl border border-border bg-card p-1"
      onKeyDown={onKeyDown}
      ref={listRef}
      role="tablist"
    >
      {tabs.map((tab) => {
        const selected = tab === active;
        return (
          <button
            aria-controls={`${idPrefix}-panel`}
            aria-selected={selected}
            className={cn(
              "min-h-10 flex-1 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            id={`${idPrefix}-tab-${tab}`}
            key={tab}
            onClick={() => onChange(tab)}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {TAB_LABELS[tab]}
          </button>
        );
      })}
    </div>
  );
}

function ScaleControl({
  scale,
  onChange,
  servings,
}: {
  scale: RecipeScale;
  onChange: (scale: RecipeScale) => void;
  servings: number | null | undefined;
}) {
  const atMin = scale === RECIPE_SCALES[0];
  const atMax = scale === RECIPE_SCALES[RECIPE_SCALES.length - 1];
  const scaledServings = servings ? servings * scale : null;

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        {scaledServings ? `Serves ${formatAmount(scaledServings)}` : "Batch size"}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a labelled group of buttons, not a form fieldset */}
      <div
        aria-label="Scale recipe"
        className="flex items-center rounded-xl border border-border bg-card"
        role="group"
      >
        <button
          aria-label="Make less"
          className="flex size-10 items-center justify-center rounded-l-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          disabled={atMin}
          onClick={() => onChange(stepRecipeScale(scale, -1))}
          type="button"
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <output
          aria-live="polite"
          className={cn(
            "min-w-10 text-center text-sm font-bold tabular-nums",
            scale !== 1 && "text-primary",
          )}
        >
          <span className="sr-only">Scaled </span>
          {scaleLabel(scale)}
        </output>
        <button
          aria-label="Make more"
          className="flex size-10 items-center justify-center rounded-r-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          disabled={atMax}
          onClick={() => onChange(stepRecipeScale(scale, 1))}
          type="button"
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function RecipeCookView({
  recipe,
  className,
  readOnly = false,
  original,
  wideLayout = false,
}: {
  recipe: CookViewRecipe;
  className?: string;
  /** Hide edit/save controls; keep navigation and text-size tools. */
  readOnly?: boolean;
  /** Content of the Original tab (page photos). The tab is hidden without it. */
  original?: ReactNode;
  /**
   * On desktop, show ingredients in a sticky card beside every step at once, with the
   * original below. Editing and focus mode use the tabbed view.
   */
  wideLayout?: boolean;
}) {
  const { toast } = useToast();
  const cookFocus = useCookFocus();
  const focused = cookFocus?.focused ?? false;
  const { textSize, cycleTextSize } = useCookTextSize();
  const saveFetcher = useFetcher<CookViewActionData>({ key: `recipe-cook-save:${recipe.id}` });
  const syncFetcher = useFetcher<CookViewActionData>({ key: `recipe-cook-sync:${recipe.id}` });
  const recipeIdRef = useRef(recipe.id);
  const swiperRef = useRef<SwiperClass | null>(null);
  const clientReady = useClientReady();
  const idPrefix = useId().replaceAll(":", "");
  const desktop = useIsDesktop();

  const [tab, setTab] = useState<CookTab>("ingredients");
  const [stepIndex, setStepIndex] = useState(0);
  const [scale, setScale] = useState<RecipeScale>(1);
  const [editing, setEditing] = useState(false);
  const [ingredientsPeekOpen, setIngredientsPeekOpen] = useState(false);
  const [focusIngredientKey, setFocusIngredientKey] = useState<string | null>(null);
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [name, setName] = useState(recipe.name);
  const [description, setDescription] = useState(recipe.description ?? "");
  const [servings, setServings] = useState(recipe.servings ? String(recipe.servings) : "");
  const [link, setLink] = useState(recipe.link ?? "");
  const [ingredients, setIngredients] = useState<IngredientRow[]>(() =>
    toIngredientRows(recipe.ingredients),
  );
  const [steps, setSteps] = useState<StepRow[]>(() => toStepRows(recipe.steps));

  useEffect(() => {
    if (editing) return;

    const recipeChanged = recipeIdRef.current !== recipe.id;
    recipeIdRef.current = recipe.id;

    setName(recipe.name);
    setDescription(recipe.description ?? "");
    setServings(recipe.servings ? String(recipe.servings) : "");
    setLink(recipe.link ?? "");
    setIngredients(toIngredientRows(recipe.ingredients));
    setSteps(toStepRows(recipe.steps));
    setIngredientsPeekOpen(false);
    if (recipeChanged) {
      setTab("ingredients");
      setScale(1);
    }
    setStepIndex((index) =>
      recipeChanged ? 0 : Math.min(index, Math.max(0, recipe.steps.length - 1)),
    );
  }, [recipe, editing]);

  useFetcherSuccessToast(saveFetcher, (data) => {
    if (data.saved) {
      toast({ title: recipe.name, message: "Saved" });
      setEditing(false);
      if (data.shoppingCopyCount && data.shoppingCopyCount > 0) {
        setPendingSyncCount(data.shoppingCopyCount);
        setSyncSheetOpen(true);
      }
    }
  });

  useFetcherSuccessToast(syncFetcher, (data) => {
    if (data.synced != null && data.synced > 0) {
      setSyncSheetOpen(false);
      toast({
        title: recipe.name,
        message:
          data.synced === 1
            ? "Updated 1 shopping list copy"
            : `Updated ${data.synced} shopping list copies`,
      });
    }
  });

  useLayoutEffect(() => {
    const swiper = swiperRef.current;
    if (swiper && !swiper.destroyed && swiper.activeIndex !== stepIndex) {
      swiper.slideTo(stepIndex);
    }
  }, [stepIndex]);

  useLayoutEffect(() => {
    // Recalculate slide height after text size or focus chrome changes.
    void textSize;
    void focused;
    const swiper = swiperRef.current;
    if (!swiper || swiper.destroyed) return;
    swiper.update();
    swiper.updateAutoHeight(0);
  }, [textSize, focused]);

  const saving = saveFetcher.state !== "idle";
  const error = saveFetcher.data?.error;

  const cleanIngredients: RecipeIngredient[] = ingredients
    .filter((row) => row.name.trim().length > 0)
    .map(({ key: _key, notes, ...rest }) => {
      const trimmedNotes = notes?.trim();
      return trimmedNotes ? { ...rest, notes: trimmedNotes } : rest;
    });

  const cleanSteps: RecipeStep[] = steps
    .filter((row) => row.text.trim().length > 0)
    .map((row, order) => ({ order, text: row.text }));

  const tabs: CookTab[] = original
    ? ["ingredients", "steps", "original"]
    : ["ingredients", "steps"];
  const stepCount = recipe.steps.length;
  const scaledIngredients = useMemo(
    () => scaleIngredients(recipe.ingredients, scale),
    [recipe.ingredients, scale],
  );
  const editingStep = steps[stepIndex] ?? null;
  const intro = recipe.description?.trim() ?? "";

  function syncDraftFromRecipe() {
    setName(recipe.name);
    setDescription(recipe.description ?? "");
    setServings(recipe.servings ? String(recipe.servings) : "");
    setLink(recipe.link ?? "");
    setIngredients(toIngredientRows(recipe.ingredients));
    setSteps(toStepRows(recipe.steps));
  }

  function updateIngredient(key: string, patch: Partial<RecipeIngredient>) {
    setIngredients((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addIngredient() {
    const key = crypto.randomUUID();
    setIngredients((rows) => [...rows, { key, name: "", amount: null, unit: null, notes: "" }]);
    setFocusIngredientKey(key);
  }

  function removeIngredient(key: string) {
    setIngredients((rows) => rows.filter((row) => row.key !== key));
  }

  function updateCurrentStep(text: string) {
    setSteps((rows) => {
      if (stepIndex < rows.length) {
        return rows.map((row, index) => (index === stepIndex ? { ...row, text } : row));
      }
      const next = [...rows];
      while (next.length < stepIndex) {
        next.push({ key: crypto.randomUUID(), order: next.length, text: "" });
      }
      next.push({ key: crypto.randomUUID(), order: stepIndex, text });
      return next;
    });
  }

  function startEditing() {
    if (readOnly) return;
    setIngredientsPeekOpen(false);
    cookFocus?.setFocused(false);
    syncDraftFromRecipe();
    setEditing(true);
  }

  function cancelEditing() {
    syncDraftFromRecipe();
    setEditing(false);
  }

  function changeTab(next: CookTab) {
    setIngredientsPeekOpen(false);
    setTab(next);
  }

  function goToStep(index: number) {
    setIngredientsPeekOpen(false);
    setStepIndex(Math.min(Math.max(index, 0), Math.max(0, stepCount - 1)));
  }

  function editFromWide(nextTab: "ingredients" | "steps", index = 0) {
    setTab(nextTab);
    setStepIndex(index);
    startEditing();
  }

  const wide = wideLayout && desktop && !editing && !focused;
  const wideView = wide ? (
    <div className="grid grid-cols-[340px_minmax(0,1fr)] items-start gap-8">
      <section
        aria-labelledby={`${idPrefix}-wide-ingredients`}
        className="sticky top-0 flex max-h-[calc(100dvh-7rem)] flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-card p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
            id={`${idPrefix}-wide-ingredients`}
          >
            Ingredients
          </h2>
          {readOnly ? null : (
            <Button
              aria-label="Edit ingredients"
              className="-my-2 size-9"
              onClick={() => editFromWide("ingredients")}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Pencil className="size-4" />
            </Button>
          )}
        </div>
        {recipe.ingredients.some((ingredient) => ingredient.amount != null) ? (
          <ScaleControl onChange={setScale} scale={scale} servings={recipe.servings} />
        ) : null}
        <CookIngredientsList ingredients={scaledIngredients} textSize={textSize} />
      </section>

      <div className="flex min-w-0 flex-col gap-7">
        {intro ? (
          <p
            className={cn(
              "whitespace-pre-wrap leading-relaxed text-muted-foreground",
              COOK_STEP_TEXT_CLASS[textSize],
            )}
          >
            {intro}
          </p>
        ) : null}
        <section aria-labelledby={`${idPrefix}-wide-steps`} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
              id={`${idPrefix}-wide-steps`}
            >
              Steps
            </h2>
            <div className="-my-1 flex items-center gap-0.5">
              <KeepScreenOnToggle compact />
              <Button
                aria-label={`Text size ${textSize + 1} of 3. Cycle text size`}
                className="size-9"
                onClick={cycleTextSize}
                size="icon"
                type="button"
                variant="ghost"
              >
                <ALargeSmall className="size-4" />
              </Button>
            </div>
          </div>
          {stepCount === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">No steps yet.</p>
          ) : (
            <ol className="flex flex-col">
              {recipe.steps.map((step, index) => (
                <li
                  className="group flex gap-4 border-b border-border/60 py-4 last:border-b-0"
                  key={`wide-step-${step.order}`}
                >
                  <span
                    aria-hidden
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[0.8125rem] font-bold text-primary-foreground"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="sr-only">Step {index + 1}. </span>
                    <CookStepText ingredients={scaledIngredients} step={step} textSize={textSize} />
                  </div>
                  {readOnly ? null : (
                    <Button
                      aria-label={`Edit step ${index + 1}`}
                      className="-mt-1 size-9 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      onClick={() => editFromWide("steps", index)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
        {original ? (
          <section aria-labelledby={`${idPrefix}-wide-original`} className="flex flex-col gap-3">
            <h2
              className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
              id={`${idPrefix}-wide-original`}
            >
              Original
            </h2>
            {original}
          </section>
        ) : null}
      </div>
    </div>
  ) : null;

  const panelTitle =
    tab === "steps"
      ? stepCount > 0 || editing
        ? `Step ${stepIndex + 1} of ${Math.max(stepCount, stepIndex + 1)}`
        : "Steps"
      : TAB_LABELS[tab];

  return (
    <div className={cn("flex flex-col gap-3", focused && "h-full min-h-0", className)}>
      {error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {readOnly ? null : (
        <ConfirmSheet
          FormComponent={syncFetcher.Form as ComponentType<ConfirmFormProps>}
          cancelLabel="Not now"
          confirmLabel="Update shopping list"
          description={shoppingCopyDescription(pendingSyncCount)}
          intent="sync-to-shopping"
          onOpenChange={setSyncSheetOpen}
          open={syncSheetOpen}
          title="Update shopping list?"
        />
      )}

      {wideView ?? (
        <>
          {focused && !editing ? (
            <p className="truncate pt-2 text-sm font-semibold text-muted-foreground">
              {capitalizeFirst(recipe.name)}
            </p>
          ) : null}

          <CookTabs active={tab} idPrefix={idPrefix} onChange={changeTab} tabs={tabs} />

          <Card
            aria-labelledby={`${idPrefix}-tab-${tab}`}
            className={cn(focused && "flex min-h-0 flex-1 flex-col")}
            id={`${idPrefix}-panel`}
            role="tabpanel"
          >
            <CardHeader className="gap-3 space-y-0 p-4">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="min-w-0 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  {tab === "steps" || editing ? panelTitle : null}
                  {editing ? " · Edit" : null}
                </CardTitle>
                {editing && !readOnly ? (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      disabled={saving}
                      onClick={cancelEditing}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Cancel
                    </Button>
                    <saveFetcher.Form method="post">
                      <input name="intent" type="hidden" value="update" />
                      <input name="name" type="hidden" value={name} />
                      <input name="description" type="hidden" value={description} />
                      <input name="link" type="hidden" value={link} />
                      <input name="servings" type="hidden" value={servings} />
                      <input
                        name="ingredientsJson"
                        type="hidden"
                        value={JSON.stringify(cleanIngredients)}
                      />
                      <input name="stepsJson" type="hidden" value={JSON.stringify(cleanSteps)} />
                      <Button disabled={saving || !name.trim()} size="sm" type="submit">
                        {saving ? "Saving…" : "Save"}
                      </Button>
                    </saveFetcher.Form>
                  </div>
                ) : (
                  <div className="-my-1 flex shrink-0 items-center gap-0.5">
                    {tab === "steps" && stepCount > 0 ? (
                      <Button
                        aria-label="Show ingredients"
                        className="size-9"
                        onClick={() => setIngredientsPeekOpen(true)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <List className="size-4" />
                      </Button>
                    ) : null}
                    <KeepScreenOnToggle compact />
                    {tab === "original" ? null : (
                      <Button
                        aria-label={`Text size ${textSize + 1} of 3. Cycle text size`}
                        className="size-9"
                        onClick={cycleTextSize}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <ALargeSmall className="size-4" />
                      </Button>
                    )}
                    {cookFocus ? (
                      <Button
                        aria-label={focused ? "Exit focus mode" : "Enter focus mode"}
                        className="size-9"
                        onClick={() => cookFocus.toggleFocused()}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        {focused ? (
                          <Minimize2 className="size-4" />
                        ) : (
                          <Maximize2 className="size-4" />
                        )}
                      </Button>
                    ) : null}
                    {readOnly || tab === "original" ? null : (
                      <Button
                        aria-label={
                          tab === "ingredients" ? "Edit ingredients" : `Edit step ${stepIndex + 1}`
                        }
                        className="size-9"
                        onClick={startEditing}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {tab === "steps" && !editing && stepCount > 1 ? (
                <div aria-hidden className="flex flex-wrap items-center gap-1.5">
                  {recipe.steps.map((step, index) => (
                    <button
                      className={cn(
                        "h-1.5 rounded-full transition-all",
                        index === stepIndex
                          ? "w-6 bg-primary"
                          : "w-1.5 bg-border hover:bg-muted-foreground",
                      )}
                      key={`dot-${step.order}`}
                      onClick={() => goToStep(index)}
                      tabIndex={-1}
                      type="button"
                    />
                  ))}
                </div>
              ) : null}
            </CardHeader>

            <CardContent
              className={cn("flex min-h-56 flex-col gap-6 p-4 pt-0", focused && "min-h-0 flex-1")}
            >
              {editing && !readOnly && tab !== "original" ? (
                <div className="space-y-6">
                  <div className="space-y-2 border-b border-border pb-4">
                    <Input
                      aria-label="Recipe name"
                      className="text-base font-semibold"
                      onChange={(event) => setName(event.target.value)}
                      required
                      value={name}
                    />
                    <Textarea
                      aria-label="Description"
                      className="min-h-20 text-sm leading-relaxed"
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Optional description"
                      rows={3}
                      value={description}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Input
                        aria-label="Servings"
                        className="w-28"
                        inputMode="numeric"
                        min={1}
                        onChange={(event) => setServings(event.target.value)}
                        placeholder="Servings"
                        type="number"
                        value={servings}
                      />
                      <Input
                        aria-label="Source link"
                        className="min-w-48 flex-1"
                        onChange={(event) => setLink(event.target.value)}
                        placeholder="https://..."
                        type="url"
                        value={link}
                      />
                    </div>
                  </div>

                  {tab === "ingredients" ? (
                    <IngredientEditor
                      focusQuantityKey={focusIngredientKey}
                      ingredients={ingredients}
                      onAdd={addIngredient}
                      onChange={updateIngredient}
                      onRemove={removeIngredient}
                    />
                  ) : (
                    <>
                      <Textarea
                        aria-label={`Step ${stepIndex + 1}`}
                        className="min-h-32 text-base leading-relaxed"
                        onChange={(event) => updateCurrentStep(event.target.value)}
                        placeholder="Step"
                        rows={5}
                        value={editingStep?.text ?? ""}
                      />
                      <div className="space-y-2 border-t border-border pt-4">
                        <h3 className="text-sm font-semibold uppercase tracking-[0.06em]">
                          Ingredients
                        </h3>
                        <IngredientEditor
                          focusQuantityKey={focusIngredientKey}
                          ingredients={ingredients}
                          onAdd={addIngredient}
                          onChange={updateIngredient}
                          onRemove={removeIngredient}
                        />
                      </div>
                    </>
                  )}
                </div>
              ) : tab === "ingredients" ? (
                <div className={cn("space-y-5", focused && "min-h-0 flex-1 overflow-y-auto")}>
                  {intro ? (
                    <p
                      className={cn(
                        "whitespace-pre-wrap leading-relaxed text-muted-foreground",
                        COOK_STEP_TEXT_CLASS[textSize],
                      )}
                    >
                      {intro}
                    </p>
                  ) : null}
                  {recipe.ingredients.some((ingredient) => ingredient.amount != null) ? (
                    <ScaleControl onChange={setScale} scale={scale} servings={recipe.servings} />
                  ) : null}
                  <CookIngredientsList ingredients={scaledIngredients} textSize={textSize} />
                  {stepCount > 0 ? (
                    <Button
                      className="h-11 w-full rounded-xl"
                      onClick={() => {
                        goToStep(0);
                        changeTab("steps");
                      }}
                      type="button"
                      variant="outline"
                    >
                      Start cooking
                      <ChevronRight className="size-4" />
                    </Button>
                  ) : null}
                </div>
              ) : tab === "steps" ? (
                <>
                  <div className={cn("min-w-0 flex-1", focused && "min-h-0 overflow-y-auto")}>
                    {!clientReady || stepCount <= 1 ? (
                      <CookStepText
                        ingredients={scaledIngredients}
                        step={recipe.steps[stepIndex]}
                        textSize={textSize}
                      />
                    ) : (
                      <Swiper
                        autoHeight
                        className="cook-swiper"
                        initialSlide={stepIndex}
                        onDestroy={() => {
                          swiperRef.current = null;
                        }}
                        onSlideChange={(swiper) => {
                          setIngredientsPeekOpen(false);
                          setStepIndex(swiper.activeIndex);
                        }}
                        onSwiper={(swiper) => {
                          swiperRef.current = swiper;
                          if (swiper.activeIndex !== stepIndex) {
                            swiper.slideTo(stepIndex, 0);
                          }
                        }}
                        slidesPerView={1}
                        // Gap so the next step's highlights don't peek in at the edge.
                        spaceBetween={32}
                        touchEventsTarget="container"
                        touchStartPreventDefault={false}
                      >
                        {recipe.steps.map((step) => (
                          <SwiperSlide key={`step-${step.order}`}>
                            <CookStepText
                              ingredients={scaledIngredients}
                              step={step}
                              textSize={textSize}
                            />
                          </SwiperSlide>
                        ))}
                      </Swiper>
                    )}
                  </div>

                  {stepCount > 0 ? (
                    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-4">
                      {stepIndex > 0 ? (
                        <Button
                          className="h-11"
                          onClick={() => goToStep(stepIndex - 1)}
                          type="button"
                          variant="outline"
                        >
                          <ChevronLeft className="size-4" />
                          Back
                        </Button>
                      ) : (
                        <Button
                          className="h-11"
                          onClick={() => changeTab("ingredients")}
                          type="button"
                          variant="outline"
                        >
                          <ChevronLeft className="size-4" />
                          Ingredients
                        </Button>
                      )}
                      {stepIndex < stepCount - 1 ? (
                        <Button
                          className="h-11"
                          onClick={() => goToStep(stepIndex + 1)}
                          type="button"
                        >
                          Next
                          <ChevronRight className="size-4" />
                        </Button>
                      ) : (
                        <Button
                          className="h-11"
                          onClick={() => changeTab("ingredients")}
                          type="button"
                          variant="outline"
                        >
                          Done
                        </Button>
                      )}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className={cn(focused && "min-h-0 flex-1 overflow-y-auto")}>{original}</div>
              )}
            </CardContent>
          </Card>

          <IngredientsPeekSheet
            ingredients={scaledIngredients}
            onOpenChange={setIngredientsPeekOpen}
            open={ingredientsPeekOpen}
            textSize={textSize}
          />
        </>
      )}
    </div>
  );
}
