import { useState } from "react";

import { capitalizeFirst } from "~/lib/display-case";
import { layoutRecipeChart, type RecipeChartPlan } from "~/lib/recipe-chart";
import type { RecipeIngredient } from "~/lib/recipe-schema";
import { formatIngredientLabel } from "~/lib/units";
import { cn } from "~/lib/utils";

const CELL_CLASS: Record<"setup" | "ingredient" | "step" | "blank", string> = {
  setup: "justify-center text-center italic text-muted-foreground",
  ingredient: "",
  step: "justify-center bg-saffron-tint text-center font-semibold text-primary",
  blank: "",
};

/** Narrowest the ingredient column and each step column get, in em of the chart's text. */
const INGREDIENT_EM = 9;
const STEP_EM = 5.5;
/** The chart's text size when there is room: text-sm. */
const FULL_SIZE = "0.875rem";
/** Zooming in makes the text at least this much bigger than when fitted. */
const ZOOM = 1.6;

/**
 * A recipe's method as a chart: ingredients down the left, each step to the
 * right of what it combines, read left to right to the finished dish.
 *
 * Every size in the chart is in em, so one font size scales all of it. By
 * default that size is as big as fits the width (up to text-sm), so the whole
 * chart is on screen; tapping it zooms in to readable text, scrolled sideways.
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
  const layout = layoutRecipeChart(ingredients.length, plan);
  if (!layout) {
    return <p className="text-sm text-muted-foreground">Couldn't draw a chart for this recipe.</p>;
  }
  const steps = layout.cols - 1;
  // The chart's narrowest width in em; 4px of borders and gaps per column aside.
  const widthEm = INGREDIENT_EM + steps * STEP_EM + 0.5;
  const fitted = `min(${FULL_SIZE}, calc((100cqi - ${layout.cols * 2 + 4}px) / ${widthEm}))`;
  const fontSize = zoomed ? `max(${FULL_SIZE}, calc(${ZOOM} * ${fitted}))` : fitted;

  return (
    <div className={cn("@container flex flex-col gap-2", className)}>
      <div className={cn("rounded-2xl", zoomed && "overflow-x-auto")}>
        {/* Spans, not divs: a button may only hold phrasing content. */}
        <button
          aria-label={
            zoomed ? "Recipe chart. Tap to fit the screen" : "Recipe chart. Tap to zoom in"
          }
          aria-pressed={zoomed}
          className={cn(
            "grid w-full gap-0.5 overflow-hidden rounded-2xl border-2 border-border bg-border text-left leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            zoomed ? "cursor-zoom-out" : "cursor-zoom-in",
          )}
          onClick={() => setZoomed((value) => !value)}
          style={{
            fontSize,
            gridTemplateColumns: `minmax(${INGREDIENT_EM}em, 2.4fr) repeat(${steps}, minmax(${STEP_EM}em, 1fr))`,
            minWidth: zoomed ? `${widthEm}em` : undefined,
          }}
          type="button"
        >
          {layout.cells.map((cell) => {
            const text =
              cell.kind === "ingredient"
                ? capitalizeFirst(formatIngredientLabel(ingredients[cell.ingredientIndex]))
                : cell.kind === "blank"
                  ? ""
                  : capitalizeFirst(cell.text);
            return (
              <span
                aria-hidden={cell.kind === "blank" || undefined}
                className={cn(
                  "flex items-center bg-card px-[0.85em] py-[0.7em]",
                  CELL_CLASS[cell.kind],
                )}
                key={`${cell.row}-${cell.col}`}
                style={{
                  gridRow: `${cell.row + 1} / span ${cell.rowSpan}`,
                  gridColumn: `${cell.col + 1} / span ${cell.colSpan}`,
                }}
              >
                {text}
              </span>
            );
          })}
        </button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        {zoomed ? "Tap the chart to fit it to the screen." : "Tap the chart to zoom in."}
        {version === undefined ? null : ` Chart v${version}.`}
      </p>
    </div>
  );
}
