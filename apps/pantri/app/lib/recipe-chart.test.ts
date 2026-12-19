import { describe, expect, it } from "vitest";

import {
  type ChartCell,
  layoutRecipeChart,
  type RecipeChartPlan,
  sameRecipeChartSource,
} from "~/lib/recipe-chart";

/** The grid as text, one string per cell: "kind@row,col rowSpan×colSpan text". */
function describeCells(cells: ChartCell[]): string[] {
  return cells
    .map((cell) => {
      const what =
        cell.kind === "ingredient"
          ? `I${cell.ingredientIndex + 1}`
          : cell.kind === "blank"
            ? "blank"
            : `${cell.kind}:${cell.text}`;
      return `${cell.row},${cell.col} ${cell.rowSpan}x${cell.colSpan} ${what}`;
    })
    .sort((a, b) => {
      const [ar, ac] = a.split(" ")[0].split(",").map(Number);
      const [br, bc] = b.split(" ")[0].split(",").map(Number);
      return ar - br || ac - bc;
    });
}

describe("layoutRecipeChart", () => {
  it("lays out a brownie-style chart with shared blank cells", () => {
    // 1 butter, 2 sugar, 3 vanilla, 4 coffee, 5 eggs, 6 flour, 7 cocoa, 8 soda, 9 salt.
    const plan: RecipeChartPlan = {
      setup: ["Butter and flour the tin", "Preheat the oven"],
      steps: [
        { action: "melt", inputs: ["I1"] },
        { action: "mix", inputs: ["S1", "I2", "I3", "I4"] },
        { action: "mix", inputs: ["S2", "I5"] },
        { action: "fold in", inputs: ["S3", "I6", "I7", "I8", "I9"] },
        { action: "bake 30 to 40 min", inputs: ["S4"] },
      ],
    };
    const layout = layoutRecipeChart(9, plan);
    expect(layout).not.toBeNull();
    if (!layout) return;
    expect(layout.rows).toBe(11);
    expect(layout.cols).toBe(6);
    expect(layout.ingredientOrder).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(describeCells(layout.cells)).toEqual([
      "0,0 1x6 setup:Butter and flour the tin",
      "1,0 1x6 setup:Preheat the oven",
      "2,0 1x1 I1",
      "2,1 1x1 step:melt",
      "2,2 4x1 step:mix",
      "2,3 5x1 step:mix",
      "2,4 9x1 step:fold in",
      "2,5 9x1 step:bake 30 to 40 min",
      "3,0 1x1 I2",
      "3,1 3x1 blank",
      "4,0 1x1 I3",
      "5,0 1x1 I4",
      "6,0 1x1 I5",
      "6,1 1x2 blank",
      "7,0 1x1 I6",
      "7,1 4x3 blank",
      "8,0 1x1 I7",
      "9,0 1x1 I8",
      "10,0 1x1 I9",
    ]);
  });

  it("puts ingredients next to the step that uses them", () => {
    // Sauce (I3, I4) is made first in the list but the pasta (I1, I2) comes first in the plan.
    const layout = layoutRecipeChart(4, {
      setup: [],
      steps: [
        { action: "boil", inputs: ["I1", "I2"] },
        { action: "simmer", inputs: ["I4", "I3"] },
        { action: "toss", inputs: ["S1", "S2"] },
      ],
    });
    expect(layout?.ingredientOrder).toEqual([0, 1, 3, 2]);
    expect(layout?.cols).toBe(3);
  });

  it("repairs a plan with mistakes", () => {
    const layout = layoutRecipeChart(3, {
      setup: ["  "],
      steps: [
        { action: "chop", inputs: ["I1", "I1", "I9", "S5"] },
        { action: "fry", inputs: ["S1", "I2"] },
        { action: "warm plates", inputs: [] },
        { action: "garnish", inputs: ["S1"] },
      ],
    });
    expect(layout).not.toBeNull();
    if (!layout) return;
    // S1 goes to its last use (garnish), so fry keeps only I2. I3 was never
    // used: it joins the final step, along with fry, the other loose end.
    expect(layout.ingredientOrder).toEqual([1, 2, 0]);
    expect(describeCells(layout.cells)).toEqual([
      "0,0 1x1 I2",
      "0,1 1x1 step:fry",
      "0,2 3x1 step:garnish",
      "1,0 1x1 I3",
      "1,1 1x1 blank",
      "2,0 1x1 I1",
      "2,1 1x1 step:chop",
    ]);
  });

  it("joins several final steps into the last one", () => {
    const layout = layoutRecipeChart(2, {
      setup: [],
      steps: [
        { action: "roast", inputs: ["I1"] },
        { action: "dress", inputs: ["I2"] },
      ],
    });
    expect(layout && describeCells(layout.cells)).toEqual([
      "0,0 1x1 I1",
      "0,1 1x1 step:roast",
      "0,2 2x1 step:dress",
      "1,0 1x1 I2",
      "1,1 1x1 blank",
    ]);
  });

  it("joins in what a step with no action would have used, instead of losing it", () => {
    // 1 butter, 2 sugar, 3 flour. Step 2 has no action, so it's left out, but the melted
    // butter and the sugar it took still go into the chart, as loose ends of the last step.
    const layout = layoutRecipeChart(3, {
      setup: [],
      steps: [
        { action: "melt", inputs: ["I1"] },
        { action: " ", inputs: ["S1", "I2"] },
        { action: "bake", inputs: ["I3"] },
      ],
    });
    expect(layout?.ingredientOrder.sort()).toEqual([0, 1, 2]);
    expect(describeCells(layout?.cells ?? [])).toEqual([
      "0,0 1x1 I1",
      "0,1 1x1 step:melt",
      "0,2 3x1 step:bake",
      "1,0 1x1 I2",
      "1,1 2x1 blank",
      "2,0 1x1 I3",
    ]);
  });

  it("returns null when no step uses an ingredient", () => {
    expect(layoutRecipeChart(2, { setup: ["Preheat"], steps: [] })).toBeNull();
    expect(
      layoutRecipeChart(2, { setup: [], steps: [{ action: "serve", inputs: ["X1"] }] }),
    ).toBeNull();
  });
});

describe("sameRecipeChartSource", () => {
  const recipe = {
    ingredients: [
      { name: "flour", amount: 200, unit: "g" },
      { name: "eggs", amount: 2, unit: null },
    ],
    steps: [
      { order: 2, text: "Bake." },
      { order: 1, text: "Mix." },
    ],
  };

  it("matches the same ingredients and method, whatever order the steps are stored in", () => {
    expect(sameRecipeChartSource(recipe, { ...recipe, steps: [...recipe.steps].reverse() })).toBe(
      true,
    );
  });

  it("doesn't match once the ingredients are reordered or changed", () => {
    expect(
      sameRecipeChartSource(recipe, { ...recipe, ingredients: [...recipe.ingredients].reverse() }),
    ).toBe(false);
    expect(
      sameRecipeChartSource(recipe, {
        ...recipe,
        ingredients: [recipe.ingredients[0], { name: "eggs", amount: 3, unit: null }],
      }),
    ).toBe(false);
  });
});
