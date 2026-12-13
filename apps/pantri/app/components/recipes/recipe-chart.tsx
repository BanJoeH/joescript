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

/**
 * A recipe's method as a chart: ingredients down the left, each step to the
 * right of what it combines, read left to right to the finished dish.
 */
export function RecipeChart({
  ingredients,
  plan,
  className,
}: {
  ingredients: RecipeIngredient[];
  plan: RecipeChartPlan;
  className?: string;
}) {
  const layout = layoutRecipeChart(ingredients.length, plan);
  if (!layout) {
    return <p className="text-sm text-muted-foreground">Couldn't draw a chart for this recipe.</p>;
  }
  const steps = layout.cols - 1;

  return (
    <div className={cn("overflow-x-auto rounded-2xl", className)}>
      <div
        className="grid gap-0.5 overflow-hidden rounded-2xl border-2 border-border bg-border text-sm leading-snug"
        style={{
          gridTemplateColumns: `minmax(11rem, 2.4fr) repeat(${steps}, minmax(6rem, 1fr))`,
          minWidth: `calc(11rem + ${steps} * 6rem)`,
        }}
      >
        {layout.cells.map((cell) => {
          const text =
            cell.kind === "ingredient"
              ? capitalizeFirst(formatIngredientLabel(ingredients[cell.ingredientIndex]))
              : cell.kind === "blank"
                ? ""
                : capitalizeFirst(cell.text);
          return (
            <div
              aria-hidden={cell.kind === "blank" || undefined}
              className={cn("flex items-center bg-card px-3 py-2.5", CELL_CLASS[cell.kind])}
              key={`${cell.row}-${cell.col}`}
              style={{
                gridRow: `${cell.row + 1} / span ${cell.rowSpan}`,
                gridColumn: `${cell.col + 1} / span ${cell.colSpan}`,
              }}
            >
              {text}
            </div>
          );
        })}
      </div>
    </div>
  );
}
