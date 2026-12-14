import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import type { RecipeChartPlan } from "~/lib/recipe-chart";
import { AiQuotaError } from "~/services/ai-quota.server";
import {
  type ChartRecipe,
  findSharedRecipeChart,
  loadRecipeChart,
  makeRecipeChart,
  parseRecipeChartPlan,
  RecipeChartError,
  recipeChartPrompt,
  recipeChartText,
  redrawRecipeChartIfCharted,
} from "~/services/recipe-chart.server";
import { createRecipesService } from "~/services/recipes.service";

vi.mock("~/lib/context.server", () => ({
  getPantriEnv: () => ({ BETTER_AUTH_URL: "https://pantri.test" }),
  getWorkerEnv: () => ({}),
}));

const TOAST: ChartRecipe = {
  name: "Cinnamon toast",
  ingredients: [
    { name: "bread", amount: 2, unit: "slice" },
    { name: "butter", amount: 20, unit: "g", notes: "soft" },
    { name: "sugar", amount: 1, unit: "tbsp" },
    { name: "cinnamon", amount: 0.5, unit: "tsp" },
  ],
  steps: [
    { order: 2, text: "Spread the toast with butter and sprinkle over the cinnamon sugar." },
    { order: 1, text: "Toast the bread. Mix the sugar and cinnamon." },
  ],
};

const PLAN: RecipeChartPlan = {
  setup: [],
  steps: [
    { inputs: ["I1"], action: "toast" },
    { inputs: ["I3", "I4"], action: "mix" },
    { inputs: ["S1", "I2", "S2"], action: "spread, sprinkle" },
  ],
};

function fakeAi(reply: unknown) {
  return vi.fn(async () => ({
    choices: [{ message: { role: "assistant", content: JSON.stringify(reply) } }],
  }));
}

let db: Database;
let recipeId: string;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  await local
    .insert(schema.user)
    .values({ id: "user-1", name: "Test", email: "test@example.com", emailVerified: true });
  await local.insert(schema.pantries).values({ id: "pantry-a", name: "A" });
  db = local as unknown as Database;
  const recipes = createRecipesService({
    db,
    userId: "user-1",
    pantryId: "pantry-a",
    photosBucket: {} as R2Bucket,
    recipeShares: {} as KVNamespace,
  });
  recipeId = (await recipes.create({ ...TOAST })).id;
});

describe("recipe chart prompt", () => {
  it("numbers ingredients and lists the method in order", () => {
    const text = recipeChartText(TOAST);
    expect(text).toContain("I1: 2 slices bread");
    expect(text).toContain("I2: 20g butter (soft)");
    expect(text.indexOf("1. Toast the bread")).toBeLessThan(text.indexOf("2. Spread"));
    const prompt = recipeChartPrompt(text);
    expect(prompt.user).toMatch(/<recipe>\n[\s\S]*I4: [\s\S]*<\/recipe>/);
  });

  it("reads only the expected shape from a reply", () => {
    expect(
      parseRecipeChartPlan({
        setup: ["Preheat", 3],
        steps: [{ inputs: ["I1", 2], action: "fry" }, { inputs: ["I2"] }, "junk"],
      }),
    ).toEqual({ setup: ["Preheat"], steps: [{ inputs: ["I1"], action: "fry" }] });
    expect(parseRecipeChartPlan(null)).toEqual({ setup: [], steps: [] });
  });

  it("turns the names of earlier steps into step numbers", () => {
    expect(
      parseRecipeChartPlan({
        setup: [],
        steps: [
          { makes: "Apple sauce", inputs: ["I1", "I2"], action: "simmer, blend" },
          { makes: "fried pork", inputs: ["I3", "dish"], action: "fry" },
          // A name used twice: the first step keeps it.
          { makes: "fried pork", inputs: ["I4"], action: "steam" },
          { makes: "dish", inputs: [" fried  pork ", "apple sauce", "S3"], action: "serve" },
        ],
      }),
    ).toEqual({
      setup: [],
      steps: [
        { action: "simmer, blend", inputs: ["I1", "I2"] },
        // "dish" is made later, so it isn't an earlier step: left as it is and dropped by the layout.
        { action: "fry", inputs: ["I3", "dish"] },
        { action: "steam", inputs: ["I4"] },
        { action: "serve", inputs: ["S2", "S1", "S3"] },
      ],
    });
  });
});

describe("makeRecipeChart", () => {
  it("makes a chart once, then serves the saved one until the recipe changes", async () => {
    const run = fakeAi(PLAN);
    const beforeAi = vi.fn(async () => {});
    const ai = { run } as unknown as Ai;

    expect(await loadRecipeChart(db, recipeId, TOAST)).toBeNull();
    expect(await makeRecipeChart({ db, ai, recipeId, recipe: TOAST, beforeAi })).toEqual(PLAN);
    expect(await loadRecipeChart(db, recipeId, TOAST)).toEqual(PLAN);

    // Asking again costs nothing.
    await makeRecipeChart({ db, ai, recipeId, recipe: TOAST, beforeAi });
    expect(run).toHaveBeenCalledOnce();
    expect(beforeAi).toHaveBeenCalledOnce();

    // An edited recipe no longer matches its saved chart; a new one replaces it.
    const edited = { ...TOAST, steps: [...TOAST.steps, { order: 3, text: "Eat warm." }] };
    expect(await loadRecipeChart(db, recipeId, edited)).toBeNull();
    await makeRecipeChart({ db, ai, recipeId, recipe: edited, beforeAi });
    expect(run).toHaveBeenCalledTimes(2);
    expect(await loadRecipeChart(db, recipeId, edited)).toEqual(PLAN);
  });

  it("refuses a recipe without a method, without asking the AI", async () => {
    const run = fakeAi(PLAN);
    await expect(
      makeRecipeChart({
        db,
        ai: { run } as unknown as Ai,
        recipeId,
        recipe: { ...TOAST, steps: [] },
      }),
    ).rejects.toBeInstanceOf(RecipeChartError);
    expect(run).not.toHaveBeenCalled();
  });

  it("doesn't save a plan that can't be drawn", async () => {
    const ai = { run: fakeAi({ setup: [], steps: [{ inputs: ["X9"], action: "?" }] }) };
    await expect(
      makeRecipeChart({ db, ai: ai as unknown as Ai, recipeId, recipe: TOAST }),
    ).rejects.toBeInstanceOf(RecipeChartError);
    expect(await loadRecipeChart(db, recipeId, TOAST)).toBeNull();
  });

  it("stops when the quota hook refuses", async () => {
    const run = fakeAi(PLAN);
    await expect(
      makeRecipeChart({
        db,
        ai: { run } as unknown as Ai,
        recipeId,
        recipe: TOAST,
        beforeAi: async () => {
          throw new Error("over quota");
        },
      }),
    ).rejects.toThrow("over quota");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("redrawRecipeChartIfCharted", () => {
  const EDITED: ChartRecipe = {
    ...TOAST,
    steps: [...TOAST.steps, { order: 3, text: "Eat warm." }],
  };

  it("leaves a recipe that has never been charted alone", async () => {
    const run = fakeAi(PLAN);
    await redrawRecipeChartIfCharted({
      db,
      ai: { run } as unknown as Ai,
      recipeId,
      recipe: EDITED,
    });
    expect(run).not.toHaveBeenCalled();
    expect(await loadRecipeChart(db, recipeId, EDITED)).toBeNull();
  });

  it("redraws a charted recipe after an edit, and only when it changed", async () => {
    const run = fakeAi(PLAN);
    const ai = { run } as unknown as Ai;
    await makeRecipeChart({ db, ai, recipeId, recipe: TOAST });

    await redrawRecipeChartIfCharted({ db, ai, recipeId, recipe: TOAST });
    expect(run).toHaveBeenCalledOnce();

    await redrawRecipeChartIfCharted({ db, ai, recipeId, recipe: EDITED });
    expect(run).toHaveBeenCalledTimes(2);
    expect(await loadRecipeChart(db, recipeId, EDITED)).toEqual(PLAN);
  });

  it("never rejects: a spent budget or a failing model is only logged", async () => {
    const ai = { run: fakeAi(PLAN) } as unknown as Ai;
    await makeRecipeChart({ db, ai, recipeId, recipe: TOAST });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      redrawRecipeChartIfCharted({
        db,
        ai,
        recipeId,
        recipe: EDITED,
        beforeAi: async () => {
          throw new AiQuotaError();
        },
      }),
    ).resolves.toBeUndefined();

    const broken = {
      run: vi.fn(async () => {
        throw new Error("model down");
      }),
    } as unknown as Ai;
    await expect(
      redrawRecipeChartIfCharted({ db, ai: broken, recipeId, recipe: EDITED }),
    ).resolves.toBeUndefined();

    // The old chart is kept until a redraw succeeds.
    expect(await loadRecipeChart(db, recipeId, TOAST)).toEqual(PLAN);
    info.mockRestore();
    error.mockRestore();
  });
});

describe("findSharedRecipeChart", () => {
  const TOKEN = "shareTokenAbcdef1234";

  it("serves the shared recipe's chart only while it matches what was shared", async () => {
    await db
      .update(schema.recipes)
      .set({ shareToken: TOKEN })
      .where(eq(schema.recipes.id, recipeId));
    expect(await (await findSharedRecipeChart(db, TOKEN))(TOAST)).toBeNull();

    await makeRecipeChart({
      db,
      ai: { run: fakeAi(PLAN) } as unknown as Ai,
      recipeId,
      recipe: TOAST,
    });
    expect(await (await findSharedRecipeChart(db, TOKEN))(TOAST)).toEqual(PLAN);

    const edited = { ...TOAST, steps: [...TOAST.steps, { order: 3, text: "Eat warm." }] };
    expect(await (await findSharedRecipeChart(db, TOKEN))(edited)).toBeNull();
    expect(await (await findSharedRecipeChart(db, "someOtherToken12345"))(TOAST)).toBeNull();

    await db
      .update(schema.recipes)
      .set({ deletedAt: new Date() })
      .where(eq(schema.recipes.id, recipeId));
    expect(await (await findSharedRecipeChart(db, TOKEN))(TOAST)).toBeNull();
  });
});
