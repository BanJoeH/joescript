import { Check, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import {
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Await } from "react-router";

import { KeepScreenOnToggle } from "~/components/keep-screen-on-toggle";
import { Link } from "~/components/link";
import { Button } from "~/components/ui/button";
import {
  COOK_INGREDIENT_TEXT_CLASS,
  COOK_STEP_TEXT_CLASS,
  COOK_TEXT_SIZES,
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
import { cn } from "~/lib/utils";
import type { RecipeRecord } from "~/services/recipes.service";

/** Minimal recipe shape needed to cook through ingredients and steps. */
export type CookViewRecipe = Pick<
  RecipeRecord,
  "id" | "name" | "description" | "link" | "servings" | "ingredients" | "steps"
>;

const SECTION_TITLE_CLASS = "text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground";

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
    <ul className="divide-y divide-border/60">
      {ingredients.map((ingredient) => (
        <li
          className={cn("py-2 leading-snug", COOK_INGREDIENT_TEXT_CLASS[textSize])}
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

/** A step's text with its ingredients marked; tapping one shows its quantity. */
function CookStepText({
  step,
  ingredients,
  textSize,
}: {
  step: RecipeStep;
  ingredients: RecipeIngredient[];
  textSize: CookTextSize;
}) {
  const [active, setActive] = useState<{
    ingredientIndex: number;
    key: string;
    anchor: HTMLElement;
  } | null>(null);

  const segments = linkStepIngredients(step.text, ingredients);
  const activeIngredient = active ? ingredients[active.ingredientIndex] : null;
  let segmentOffset = 0;

  return (
    <>
      <p className={cn("leading-relaxed whitespace-pre-wrap", COOK_STEP_TEXT_CLASS[textSize])}>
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
                "step-ingredient pointer-events-auto -mx-0.5 rounded-[3px] box-decoration-clone px-0.5 font-medium",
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
      </p>

      {active && activeIngredient ? (
        <IngredientQuantityTooltip
          anchor={active.anchor}
          label={formatIngredientLabel(activeIngredient)}
          onClose={() => setActive(null)}
        />
      ) : null}
    </>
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
      <fieldset
        aria-label="Scale recipe"
        className="m-0 flex min-w-0 items-center rounded-xl border border-border bg-background p-0"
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
      </fieldset>
    </div>
  );
}

/** Scaled amounts look as sure as the originals, so say plainly what scaling can't fix. */
function ScaleNotice({ scale, onReset }: { scale: RecipeScale; onReset: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm leading-snug">
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Scaled {scaleLabel(scale)}.</span> Cooking times, tin sizes
        and baking ratios aren't adjusted.
      </p>
      <button
        className="-my-1 min-h-8 shrink-0 rounded-md px-2 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onReset}
        type="button"
      >
        Reset
      </button>
    </div>
  );
}

function TextSizeControl() {
  const { textSize, setTextSize } = useCookTextSize();
  const index = COOK_TEXT_SIZES.indexOf(textSize);
  const smaller = COOK_TEXT_SIZES[index - 1];
  const larger = COOK_TEXT_SIZES[index + 1];
  const buttonClass =
    "flex h-9 items-center px-3 text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-40";

  return (
    <fieldset
      aria-label="Text size"
      className="m-0 flex min-w-0 overflow-hidden rounded-full border border-border bg-card p-0"
    >
      <button
        aria-label="Smaller text"
        className={cn(buttonClass, "text-xs")}
        disabled={smaller == null}
        onClick={() => smaller != null && setTextSize(smaller)}
        type="button"
      >
        A
      </button>
      <button
        aria-label="Larger text"
        className={cn(buttonClass, "border-l border-border text-base font-semibold")}
        disabled={larger == null}
        onClick={() => larger != null && setTextSize(larger)}
        type="button"
      >
        A
      </button>
    </fieldset>
  );
}

function plainStepText(step: RecipeStep | undefined) {
  return step?.text.replace(/\s+/g, " ").trim() ?? "";
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/**
 * Where you are in the recipe: null before you start, `count` once every step is done.
 * Shared by the step list and the step bar, which live in different parts of the page.
 */
function useCookProgress(count: number) {
  const [current, setCurrent] = useState<number | null>(null);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  function scrollToStep(index: number) {
    stepRefs.current[index]?.scrollIntoView({ block: "center", behavior: scrollBehavior() });
  }

  function goTo(index: number, scroll: boolean) {
    const next = Math.min(Math.max(index, 0), count);
    setCurrent(next);
    if (scroll && next < count) scrollToStep(next);
  }

  return { current, count, stepRefs, scrollToStep, goTo };
}

type CookProgress = ReturnType<typeof useCookProgress>;

/** Every step at once. The current step is outlined and earlier ones fade; tap one to move. */
function CookStepList({
  steps,
  ingredients,
  textSize,
  progress,
}: {
  steps: RecipeStep[];
  ingredients: RecipeIngredient[];
  textSize: CookTextSize;
  progress: CookProgress;
}) {
  const { current, stepRefs, goTo } = progress;

  if (steps.length === 0) {
    return <p className="py-3 text-sm text-muted-foreground">No steps yet.</p>;
  }

  return (
    <ol className="flex flex-col gap-1">
      {steps.map((step, index) => {
        const isCurrent = index === current;
        const done = current != null && index < current;
        return (
          <li
            className={cn(
              "relative flex gap-3 rounded-2xl border px-3 py-3.5 transition-[opacity,background-color,border-color]",
              isCurrent ? "border-primary bg-card" : "border-transparent",
              done && "opacity-50",
            )}
            key={`step-${step.order}`}
            ref={(node) => {
              stepRefs.current[index] = node;
            }}
          >
            <button
              aria-current={isCurrent ? "step" : undefined}
              aria-label={`Go to step ${index + 1}`}
              className="absolute inset-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => goTo(index, false)}
              type="button"
            />
            <span
              aria-hidden
              className={cn(
                "pointer-events-none relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-bold",
                isCurrent
                  ? "bg-primary text-primary-foreground"
                  : done
                    ? "border-[1.5px] border-muted-foreground text-muted-foreground"
                    : "bg-secondary text-secondary-foreground",
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <div className="pointer-events-none relative min-w-0 flex-1">
              <span className="sr-only">Step {index + 1}. </span>
              <CookStepText ingredients={ingredients} step={step} textSize={textSize} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Back, where you are (tap to scroll back to it) and Next. Sticky to the bottom of the
 * screen, lifted above a page's own fixed bottom bar via --fixed-bottom-bar.
 */
function CookStepBar({
  steps,
  progress,
  className,
  doneTo,
}: {
  steps: RecipeStep[];
  progress: CookProgress;
  className?: string;
  /** Where Done goes once every step is done; without it the bar offers Start again. */
  doneTo?: string;
}) {
  const { current, count, goTo, scrollToStep } = progress;
  const finished = current === count;
  const label =
    current == null ? "Ready to cook" : finished ? "All done" : `Step ${current + 1} of ${count}`;
  const text =
    current == null
      ? plainStepText(steps[0])
      : finished
        ? doneTo
          ? "Tap a step to go back to it."
          : "Every step is done."
        : plainStepText(steps[current]);
  const nextLabel =
    current == null
      ? "Start"
      : finished
        ? "Start again"
        : current === count - 1
          ? "Finish"
          : "Next";

  return (
    <div
      className={cn(
        "sticky bottom-[calc(var(--fixed-bottom-bar,0px)+0.75rem)] z-10 flex items-center gap-2 rounded-2xl border border-border bg-card/95 p-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md",
        className,
      )}
    >
      <Button
        aria-label="Previous step"
        className="size-11 shrink-0 rounded-xl"
        disabled={current == null || current === 0}
        onClick={() => current != null && goTo(current - 1, true)}
        size="icon"
        type="button"
        variant="outline"
      >
        <ChevronLeft className="size-5" />
      </Button>
      <button
        aria-label={`${label}. Show this step`}
        className="min-w-0 flex-1 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => scrollToStep(current == null ? 0 : Math.min(current, count - 1))}
        type="button"
      >
        <span className="block text-xs font-bold uppercase tracking-[0.08em] text-primary">
          {label}
        </span>
        <span className="block truncate text-sm text-muted-foreground">{text}</span>
      </button>
      {finished && doneTo ? (
        <Button asChild className="h-11 shrink-0 rounded-xl px-4">
          <Link to={doneTo}>
            <Check className="size-4" strokeWidth={2.5} />
            Done
          </Link>
        </Button>
      ) : (
        <Button
          className="h-11 shrink-0 rounded-xl px-4"
          onClick={() => goTo(current == null || finished ? 0 : current + 1, true)}
          type="button"
        >
          {nextLabel}
          {finished ? null : <ChevronRight className="size-4" />}
        </Button>
      )}
    </div>
  );
}

/** Rough cut-off for "longer than three lines on a phone"; measured layout would flash. */
const LONG_DESCRIPTION_CHARS = 160;

/** The description, clamped to three lines when long so the recipe itself stays near the top. */
function RecipeDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > LONG_DESCRIPTION_CHARS || text.split("\n").length > 3;
  const id = useId();

  return (
    <div className="max-w-prose">
      <p
        className={cn(
          "whitespace-pre-wrap text-base leading-relaxed text-muted-foreground",
          long && !expanded && "line-clamp-3",
        )}
        id={id}
      >
        {text}
      </p>
      {long ? (
        <button
          aria-controls={id}
          aria-expanded={expanded}
          className="-mx-1 mt-0.5 min-h-8 rounded-md px-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          {expanded ? "Less" : "More"}
        </button>
      ) : null}
    </div>
  );
}

/** The recipe's method as a chart, offered beside the list (see `RecipeChart`). */
export type CookViewChart = {
  /** Resolves to whether the chart switch is offered; it shows once it resolves true. */
  enabled: Promise<boolean>;
  /** The chart for these (scaled) ingredients, or its loading or error state. */
  render: (ingredients: RecipeIngredient[]) => ReactNode;
  /** Called when the person switches to the chart, e.g. to make one. */
  onShow: () => void;
};

type CookViewMode = "list" | "chart";

function CookViewSwitch({
  mode,
  onChange,
}: {
  mode: CookViewMode;
  onChange: (mode: CookViewMode) => void;
}) {
  const options: Array<{ value: CookViewMode; label: string }> = [
    { value: "list", label: "List" },
    { value: "chart", label: "Chart" },
  ];
  return (
    <fieldset className="m-0 flex self-start rounded-xl border border-border bg-background p-0.5">
      <legend className="sr-only">Show the recipe as</legend>
      {options.map((option) => (
        <button
          aria-pressed={mode === option.value}
          className={cn(
            "min-h-10 rounded-[10px] px-4 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === option.value &&
              "bg-primary text-primary-foreground hover:text-primary-foreground",
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

/**
 * The recipe on one page: description and original, ingredients, then every step. When
 * the view is wide enough the ingredients sit in a sticky column beside the steps. Layout
 * is CSS only (container queries on the view's own width), so the server render is
 * already the right one wherever the view is placed.
 *
 * Before you start, the step bar sits under the steps. Once you've started it moves to the
 * end of the whole view, so it stays on screen even when you scroll up to the ingredients.
 */
export function RecipeCookView({
  recipe,
  className,
  original,
  doneTo,
  chart,
}: {
  recipe: CookViewRecipe;
  className?: string;
  /** Offers a List / Chart switch; the chart replaces the ingredients and steps. */
  chart?: CookViewChart;
  /** The original page photos and source link, shown under the description. */
  original?: ReactNode;
  /** Where the step bar's Done goes once every step is done (the page you came from). */
  doneTo?: string;
}) {
  const { textSize } = useCookTextSize();
  const idPrefix = useId().replaceAll(":", "");
  const [scale, setScale] = useState<RecipeScale>(1);
  const progress = useCookProgress(recipe.steps.length);
  const scaledIngredients = useMemo(
    () => scaleIngredients(recipe.ingredients, scale),
    [recipe.ingredients, scale],
  );
  const intro = recipe.description?.trim() ?? "";
  const canScale = recipe.ingredients.some((ingredient) => ingredient.amount != null);
  const hasSteps = recipe.steps.length > 0;
  const started = progress.current != null;
  const [mode, setMode] = useState<CookViewMode>("list");
  const showChart = mode === "chart" && chart;

  return (
    <div className={cn("@container flex flex-col gap-5", className)}>
      {intro || original ? (
        <div className="flex flex-col gap-3">
          {intro ? <RecipeDescription text={intro} /> : null}
          {original}
        </div>
      ) : null}

      {chart ? (
        <Suspense fallback={null}>
          <Await errorElement={null} resolve={chart.enabled}>
            {(enabled) =>
              enabled ? (
                <CookViewSwitch
                  mode={mode}
                  onChange={(next) => {
                    setMode(next);
                    if (next === "chart") chart.onShow();
                  }}
                />
              ) : null
            }
          </Await>
        </Suspense>
      ) : null}

      {showChart ? (
        <section aria-label="Recipe chart" className="flex flex-col gap-3">
          {canScale ? (
            <ScaleControl onChange={setScale} scale={scale} servings={recipe.servings} />
          ) : null}
          {scale !== 1 ? <ScaleNotice onReset={() => setScale(1)} scale={scale} /> : null}
          {chart.render(scaledIngredients)}
        </section>
      ) : (
        <>
          <div className="grid gap-6 @2xl:grid-cols-[17.5rem_minmax(0,1fr)] @2xl:gap-8 @5xl:grid-cols-[21rem_minmax(0,1fr)]">
            <section
              aria-labelledby={`${idPrefix}-ingredients`}
              className="flex flex-col gap-3 self-start rounded-2xl border border-border bg-card p-4 @2xl:sticky @2xl:top-0 @2xl:max-h-[calc(100dvh-8rem)] @2xl:overflow-y-auto"
            >
              <h2 className={SECTION_TITLE_CLASS} id={`${idPrefix}-ingredients`}>
                Ingredients
              </h2>
              {canScale ? (
                <ScaleControl onChange={setScale} scale={scale} servings={recipe.servings} />
              ) : null}
              {scale !== 1 ? <ScaleNotice onReset={() => setScale(1)} scale={scale} /> : null}
              <CookIngredientsList ingredients={scaledIngredients} textSize={textSize} />
            </section>

            <section aria-labelledby={`${idPrefix}-steps`} className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={SECTION_TITLE_CLASS} id={`${idPrefix}-steps`}>
                  Steps
                </h2>
                <div className="flex items-center gap-2">
                  <KeepScreenOnToggle labelled />
                  <TextSizeControl />
                </div>
              </div>
              <CookStepList
                ingredients={scaledIngredients}
                progress={progress}
                steps={recipe.steps}
                textSize={textSize}
              />
              {hasSteps && !started ? (
                <CookStepBar
                  className="mt-3"
                  doneTo={doneTo}
                  progress={progress}
                  steps={recipe.steps}
                />
              ) : null}
            </section>
          </div>

          {hasSteps && started ? (
            // Lined up under the steps column when the ingredients sit beside it.
            <CookStepBar
              className="@2xl:ml-[19.5rem] @5xl:ml-[23rem]"
              doneTo={doneTo}
              progress={progress}
              steps={recipe.steps}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
