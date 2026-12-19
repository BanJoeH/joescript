/**
 * A recipe chart: the method drawn as a table. Each ingredient is a row on
 * the left; each step is a cell to the right of the ingredients (and earlier
 * steps) it combines, spanning their rows, so the recipe reads left to right
 * down to one final cell. Steps that use no ingredients ("Preheat the oven")
 * sit across the top.
 */

import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";

/**
 * What a chart is drawn from: the ingredients, whose order its I-numbers follow, and the
 * method in order. A chart fits a recipe only while these are the same.
 */
export function recipeChartSource(recipe: {
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}): [Array<[string, number | null, string | null, string | null]>, string[]] {
  return [
    recipe.ingredients.map((item) => [item.name, item.amount, item.unit, item.notes ?? null]),
    [...recipe.steps].sort((a, b) => a.order - b.order).map((step) => step.text),
  ];
}

/** Whether a chart made for one copy of a recipe fits another copy of it. */
export function sameRecipeChartSource(
  a: Parameters<typeof recipeChartSource>[0],
  b: Parameters<typeof recipeChartSource>[0],
): boolean {
  return JSON.stringify(recipeChartSource(a)) === JSON.stringify(recipeChartSource(b));
}

/**
 * What the text model returns. Ingredients are referred to as "I1", "I2"…
 * (1-based, in the recipe's order) and steps as "S1", "S2"…, in the order
 * they are listed; a step may only use steps listed before it.
 */
export type RecipeChartPlan = {
  setup: string[];
  steps: Array<{ action: string; inputs: string[] }>;
};

type ChartNode =
  | { kind: "ingredient"; index: number }
  | { kind: "step"; action: string; children: ChartNode[] };

/** One cell of the laid-out chart. Rows and columns are 0-based. */
export type ChartCell = {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
} & (
  | { kind: "setup"; text: string }
  | { kind: "ingredient"; ingredientIndex: number }
  | { kind: "step"; text: string }
  | { kind: "blank" }
);

export type RecipeChartLayout = {
  rows: number;
  cols: number;
  cells: ChartCell[];
  /** Ingredient indexes in chart order, top to bottom. */
  ingredientOrder: number[];
};

const INGREDIENT_REF = /^I(\d+)$/i;
const STEP_REF = /^S(\d+)$/i;

/**
 * Build the tree a plan describes, repairing what a model gets wrong:
 * unknown or repeated references are dropped, steps that use nothing are
 * left out, an ingredient listed twice goes in at its first use and a step's
 * result at its last ("steam over the rice", then "serve with the rice"), and loose ends (unused ingredients, several final steps) are
 * joined into the last step. A step with no action is left out before anything is taken
 * from it, so what it would have used is joined in as a loose end, never lost. Null when
 * no step uses an ingredient.
 */
function buildTree(ingredientCount: number, plan: RecipeChartPlan): ChartNode | null {
  const usedIngredients = new Set<number>();
  const usedSteps = new Set<number>();
  const steps: Array<ChartNode | null> = [];

  const hasAction = (step: RecipeChartPlan["steps"][number]) => step.action.trim() !== "";

  const lastUse = new Map<number, number>();
  plan.steps.forEach((step, stepIndex) => {
    if (!hasAction(step)) return;
    for (const raw of step.inputs) {
      const earlier = STEP_REF.exec(raw.trim());
      const index = earlier ? Number(earlier[1]) - 1 : -1;
      if (index >= 0 && index < stepIndex) lastUse.set(index, stepIndex);
    }
  });

  plan.steps.forEach((step, stepIndex) => {
    if (!hasAction(step)) {
      steps.push(null);
      return;
    }
    const children: ChartNode[] = [];
    for (const raw of step.inputs) {
      const ref = raw.trim();
      const ingredient = INGREDIENT_REF.exec(ref);
      if (ingredient) {
        const index = Number(ingredient[1]) - 1;
        if (index >= 0 && index < ingredientCount && !usedIngredients.has(index)) {
          usedIngredients.add(index);
          children.push({ kind: "ingredient", index });
        }
        continue;
      }
      const earlier = STEP_REF.exec(ref);
      if (earlier) {
        const index = Number(earlier[1]) - 1;
        const node = index >= 0 && index < stepIndex ? steps[index] : null;
        if (node && lastUse.get(index) === stepIndex && !usedSteps.has(index)) {
          usedSteps.add(index);
          children.push(node);
        }
      }
    }
    steps.push(children.length > 0 ? { kind: "step", action: step.action.trim(), children } : null);
  });

  const roots = steps.filter(
    (node, index): node is ChartNode => node !== null && !usedSteps.has(index),
  );
  if (roots.length === 0) return null;

  const unused: ChartNode[] = [];
  for (let index = 0; index < ingredientCount; index++) {
    if (!usedIngredients.has(index)) unused.push({ kind: "ingredient", index });
  }

  // One final step: the last loose step takes in the others and any unused
  // ingredients ("serve with salad" never mentioned the salad).
  const last = roots[roots.length - 1];
  const extra = [...roots.slice(0, -1), ...unused];
  if (extra.length === 0) return last;
  if (last.kind !== "step") return null;
  return { ...last, children: [...extra, ...last.children] };
}

function column(node: ChartNode): number {
  return node.kind === "ingredient" ? 0 : 1 + Math.max(...node.children.map(column));
}

/** Lay a plan out on a grid. Null when the plan has no usable step. */
export function layoutRecipeChart(
  ingredientCount: number,
  plan: RecipeChartPlan,
): RecipeChartLayout | null {
  const root = buildTree(ingredientCount, plan);
  if (!root) return null;

  const setup = plan.setup.map((text) => text.trim()).filter(Boolean);
  const cols = column(root) + 1;
  const cells: ChartCell[] = setup.map((text, row) => ({
    kind: "setup",
    text,
    row,
    col: 0,
    rowSpan: 1,
    colSpan: cols,
  }));
  const ingredientOrder: number[] = [];

  /** Place a node with its leaves from `firstRow`; returns how many rows it covers. */
  function place(node: ChartNode, firstRow: number): number {
    if (node.kind === "ingredient") {
      ingredientOrder.push(node.index);
      cells.push({
        kind: "ingredient",
        ingredientIndex: node.index,
        row: firstRow,
        col: 0,
        rowSpan: 1,
        colSpan: 1,
      });
      return 1;
    }

    const col = column(node);
    let row = firstRow;
    // Children that end left of the column before this step get a blank cell
    // carrying them across; neighbours that end in the same column share one.
    let gap: { row: number; rows: number; from: number } | null = null;
    const closeGap = () => {
      if (gap) {
        cells.push({
          kind: "blank",
          row: gap.row,
          col: gap.from,
          rowSpan: gap.rows,
          colSpan: col - gap.from,
        });
      }
      gap = null;
    };
    for (const child of node.children) {
      const rows = place(child, row);
      const from = column(child) + 1;
      if (from < col) {
        if (gap && gap.from === from) gap.rows += rows;
        else {
          closeGap();
          gap = { row, rows, from };
        }
      } else closeGap();
      row += rows;
    }
    closeGap();

    const rowSpan = row - firstRow;
    cells.push({ kind: "step", text: node.action, row: firstRow, col, rowSpan, colSpan: 1 });
    return rowSpan;
  }

  const ingredientRows = place(root, setup.length);
  return { rows: setup.length + ingredientRows, cols, cells, ingredientOrder };
}
