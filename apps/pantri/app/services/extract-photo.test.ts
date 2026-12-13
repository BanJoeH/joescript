import { describe, expect, it, vi } from "vitest";

import { extractRecipeFromPhotos, TEXT_MODEL } from "~/services/extract.server";

const PHOTO = { bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" };

const TRANSCRIPT = `TITLE:
LAMB SKEWERS
PAGE:
112
INGREDIENTS:
600g lamb neck fillet
olive oil
METHOD:
1. Thread the lamb onto skewers.
2. Grill for 8 minutes.`;

const STRUCTURED = {
  name: "Lamb skewers",
  description: null,
  servings: null,
  book: null,
  page: "112",
  ingredients: [
    { name: "lamb neck fillet", amount: 600, unit: "g", notes: null },
    { name: "olive oil", amount: null, unit: null, notes: null },
  ],
  steps: ["Thread the lamb onto skewers.", "Grill for 8 minutes."],
};

const DIRECT = {
  name: "Lamb skewers",
  ingredients: [{ name: "olive oil", amount: 0.5, unit: null }],
  steps: [{ order: 1, text: "Grill." }],
};

type Inputs = { question?: string; messages?: Array<{ role: string; content: string }> };

/** The user message of the last text-model call. */
function lastTextPrompt(calls: Array<[string, Inputs]>): string {
  const call = calls.filter(([model]) => model === TEXT_MODEL).at(-1);
  return call?.[1].messages?.[1]?.content ?? "";
}

const INGREDIENT_READING = "600g lamb neck fillet\nolive oil";

/** Moondream answers with `answer`; the text model with a chat completion. */
function fakeAi(options: {
  transcript?: string | Error;
  ingredients?: string;
  structured?: unknown;
  direct?: unknown;
}) {
  const run = vi.fn(async (model: string, inputs: Inputs) => {
    if (model.includes("moondream")) {
      if (inputs.question?.includes("Return exactly one valid JSON object")) {
        return { answer: JSON.stringify(options.direct) };
      }
      if (inputs.question?.startsWith("List every ingredient")) {
        return { answer: options.ingredients ?? INGREDIENT_READING };
      }
      if (options.transcript instanceof Error) throw options.transcript;
      return { answer: options.transcript };
    }
    if (options.structured instanceof Error) throw options.structured;
    return {
      choices: [{ message: { role: "assistant", content: JSON.stringify(options.structured) } }],
    };
  });
  return { run, ai: { run } as unknown as Ai };
}

describe("extractRecipeFromPhotos", () => {
  it("reads the page and its ingredients, then has the text model build the recipe", async () => {
    const { run, ai } = fakeAi({ transcript: TRANSCRIPT, structured: STRUCTURED, direct: DIRECT });

    const recipe = await extractRecipeFromPhotos({ photos: [PHOTO], ai });

    const models = run.mock.calls.map(([model]) => model);
    expect(models.filter((model) => model.includes("moondream"))).toHaveLength(2);
    expect(models.at(-1)).toBe(TEXT_MODEL);
    const user = lastTextPrompt(run.mock.calls);
    expect(user).toMatch(
      /<ingredient_reading>\n600g lamb neck fillet\nolive oil\n<\/ingredient_reading>/,
    );
    expect(user).toMatch(/<page_text>[\s\S]*Thread the lamb onto skewers[\s\S]*<\/page_text>/);

    expect(recipe.name).toBe("Lamb skewers");
    expect(recipe.page).toBe("112");
    expect(recipe.ingredients.map((item) => [item.name, item.amount ?? null])).toEqual([
      ["lamb neck fillet", 600],
      ["olive oil", null],
    ]);
    expect(recipe.steps).toHaveLength(2);
  });

  it("still builds the recipe when only the ingredient reading comes back", async () => {
    const { run, ai } = fakeAi({
      transcript: new Error("vision model timed out"),
      structured: STRUCTURED,
      direct: DIRECT,
    });

    const recipe = await extractRecipeFromPhotos({ photos: [PHOTO], ai });

    const user = lastTextPrompt(run.mock.calls);
    expect(user).toMatch(/<ingredient_reading>\n600g lamb neck fillet/);
    expect(recipe.ingredients).toHaveLength(2);
  });

  it("falls back to Moondream's own JSON when the text model fails", async () => {
    const { run, ai } = fakeAi({
      transcript: TRANSCRIPT,
      structured: new Error("model unavailable"),
      direct: DIRECT,
    });

    const recipe = await extractRecipeFromPhotos({ photos: [PHOTO], ai });

    expect(run.mock.calls.at(-1)?.[0]).toContain("moondream");
    expect(recipe.steps.map((step) => step.text)).toEqual(["Grill."]);
  });

  it("falls back to Moondream's own JSON when both readings are empty", async () => {
    const { run, ai } = fakeAi({
      transcript: "",
      ingredients: "",
      structured: STRUCTURED,
      direct: DIRECT,
    });

    const recipe = await extractRecipeFromPhotos({ photos: [PHOTO], ai });

    expect(run.mock.calls.map(([model]) => model)).not.toContain(TEXT_MODEL);
    expect(recipe.steps.map((step) => step.text)).toEqual(["Grill."]);
  });
});
