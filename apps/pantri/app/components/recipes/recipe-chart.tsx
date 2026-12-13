import { ZoomIn, ZoomOut } from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";

import { IngredientQuantityTooltip } from "~/components/recipes/ingredient-quantity-tooltip";
import { capitalizeFirst } from "~/lib/display-case";
import { layoutRecipeChart, type RecipeChartPlan } from "~/lib/recipe-chart";
import type { RecipeIngredient } from "~/lib/recipe-schema";
import { formatIngredientLabel } from "~/lib/units";
import { cn } from "~/lib/utils";

const CELL_CLASS: Record<"setup" | "ingredient" | "step" | "blank", string> = {
  setup: "justify-center text-center italic text-muted-foreground",
  ingredient:
    "text-left hover:text-primary focus-visible:relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
  step: "justify-center bg-saffron-tint text-center font-semibold text-primary",
  blank: "",
};

/** Narrowest the ingredient column and each step column get, in em of the chart's text. */
const INGREDIENT_EM = 6.5;
const STEP_EM = 5.5;
/** The chart's text size when there is room: text-sm. */
const FULL_SIZE = "0.875rem";
/** Zooming in makes the text at least this much bigger than when fitted. */
const ZOOM = 1.6;
/** Two taps this close in time (ms) and place (px) are a double tap. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 30;

/** An ingredient's name for its chart cell; the full line is a tap away. */
function ingredientName(ingredient: RecipeIngredient) {
  return capitalizeFirst(ingredient.name.trim() || formatIngredientLabel(ingredient));
}

/**
 * A recipe's method as a chart: ingredients down the left, each step to the
 * right of what it combines, read left to right to the finished dish.
 *
 * Every size in the chart is in em, so one font size scales all of it. By
 * default that size is as big as fits the width (up to text-sm), so the whole
 * chart is on screen; a double tap, or the zoom button, zooms in to readable
 * text, scrolled sideways. Ingredient cells show the name only: a tap shows the
 * amount, as ingredients in the steps do.
 */
export function RecipeChart({
  ingredients,
  plan,
  version,
  className,
}: {
  ingredients: RecipeIngredient[];
  plan: RecipeChartPlan;
  /** The prompt version that drew the chart, shown while charts are in testing. */
  version?: number;
  className?: string;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [active, setActive] = useState<{ index: number; anchor: HTMLElement } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  // When a double tap zoomed: the click that tap also makes mustn't open a quantity.
  const zoomedAt = useRef(Number.NEGATIVE_INFINITY);

  const layout = layoutRecipeChart(ingredients.length, plan);
  if (!layout) {
    return <p className="text-sm text-muted-foreground">Couldn't draw a chart for this recipe.</p>;
  }
  const steps = layout.cols - 1;
  // The chart's narrowest width in em; 4px of borders and gaps per column aside.
  const widthEm = INGREDIENT_EM + steps * STEP_EM + 0.5;
  const fitted = `min(${FULL_SIZE}, calc((100cqi - ${layout.cols * 2 + 4}px) / ${widthEm}))`;
  const fontSize = zoomed ? `max(${FULL_SIZE}, calc(${ZOOM} * ${fitted}))` : fitted;
  const activeIngredient = active ? ingredients[active.index] : null;

  function toggleZoom() {
    setActive(null);
    setZoomed((value) => !value);
  }

  // A pan or pinch cancels the pointer, so only real taps get here.
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const last = lastTap.current;
    const now = event.timeStamp;
    if (
      last &&
      now - last.time < DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < DOUBLE_TAP_PX
    ) {
      lastTap.current = null;
      zoomedAt.current = now;
      toggleZoom();
      return;
    }
    lastTap.current = { time: now, x: event.clientX, y: event.clientY };
  }

  return (
    <div className={cn("@container flex flex-col gap-2", className)}>
      <div className={cn("rounded-2xl", zoomed && "overflow-x-auto")}>
        <section
          aria-label="Recipe chart"
          className="grid w-full touch-manipulation select-none gap-0.5 overflow-hidden rounded-2xl border-2 border-border bg-border leading-snug"
          onPointerUp={onPointerUp}
          style={{
            fontSize,
            gridTemplateColumns: `minmax(${INGREDIENT_EM}em, 1.6fr) repeat(${steps}, minmax(${STEP_EM}em, 1fr))`,
            minWidth: zoomed ? `${widthEm}em` : undefined,
          }}
        >
          {layout.cells.map((cell) => {
            const className = cn(
              "flex items-center bg-card px-[0.85em] py-[0.7em]",
              CELL_CLASS[cell.kind],
            );
            const style = {
              gridRow: `${cell.row + 1} / span ${cell.rowSpan}`,
              gridColumn: `${cell.col + 1} / span ${cell.colSpan}`,
            };
            const key = `${cell.row}-${cell.col}`;

            if (cell.kind === "ingredient") {
              const index = cell.ingredientIndex;
              const isActive = active?.index === index;
              const name = ingredientName(ingredients[index]);
              return (
                <button
                  aria-describedby={isActive ? "ingredient-quantity-tooltip" : undefined}
                  aria-expanded={isActive}
                  aria-label={`${name}: show quantity`}
                  className={className}
                  key={key}
                  onClick={(event) => {
                    if (event.timeStamp - zoomedAt.current < 600) return;
                    const anchor = event.currentTarget;
                    setActive((current) => (current?.index === index ? null : { index, anchor }));
                  }}
                  style={style}
                  type="button"
                >
                  {name}
                </button>
              );
            }
            return (
              <div
                aria-hidden={cell.kind === "blank" || undefined}
                className={className}
                key={key}
                style={style}
              >
                {cell.kind === "blank" ? "" : capitalizeFirst(cell.text)}
              </div>
            );
          })}
        </section>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="m-0 text-xs text-muted-foreground">
          {zoomed
            ? "Double-tap the chart to fit it to the screen."
            : "Double-tap the chart to zoom in. Tap an ingredient for its amount."}
          {version === undefined ? null : ` Chart v${version}.`}
        </p>
        <button
          aria-label={zoomed ? "Fit the chart to the screen" : "Zoom in on the chart"}
          className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={toggleZoom}
          type="button"
        >
          {zoomed ? (
            <ZoomOut aria-hidden className="size-4" />
          ) : (
            <ZoomIn aria-hidden className="size-4" />
          )}
        </button>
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
