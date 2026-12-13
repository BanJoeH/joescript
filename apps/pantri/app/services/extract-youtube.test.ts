import { describe, expect, it, vi } from "vitest";

import { type RecipePageFetch, RecipeUrlError } from "~/lib/recipe-url";
import { extractRecipeFromUrl } from "~/services/extract.server";

const ID = "Ab3dE6gH9jK";
const VIDEO_URL = `https://youtu.be/${ID}?si=share`;

const LEMON_TART_PAGE = `
  <script type="application/ld+json">
    {
      "@type": "Recipe",
      "name": "Sharp lemon tart",
      "recipeYield": "8",
      "recipeIngredient": ["4 lemons", "150g caster sugar", "5 eggs"],
      "recipeInstructions": [
        { "@type": "HowToStep", "text": "Bake the pastry case." },
        { "@type": "HowToStep", "text": "Fill and bake until just set." }
      ]
    }
  </script>
`;

const KNIFE_PAGE = `
  <script type="application/ld+json">
    {
      "@type": "Recipe",
      "name": "Garlic butter steak",
      "recipeIngredient": ["1 steak", "2 garlic cloves", "30g butter"],
      "recipeInstructions": [{ "@type": "HowToStep", "text": "Sear the steak." }]
    }
  </script>
`;

function fakeWeb(video: { title: string; description: string }, pages: Record<string, string>) {
  return vi.fn<RecipePageFetch>(async (url) => {
    const text = url.startsWith("https://www.googleapis.com/")
      ? JSON.stringify({
          items: [{ snippet: { ...video, channelTitle: "Some Cook" } }],
        })
      : pages[url];
    if (text === undefined) {
      return {
        ok: false,
        status: 404,
        headers: new Headers(),
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "Content-Type": "text/html" }),
      arrayBuffer: async () => new TextEncoder().encode(text).buffer,
    };
  });
}

function fakeAi(reply: unknown) {
  return vi.fn(async () => ({
    choices: [{ message: { role: "assistant", content: JSON.stringify(reply) } }],
  }));
}

describe("extractRecipeFromUrl with a YouTube link", () => {
  it("imports the recipe page the description links to, without the AI", async () => {
    const fetchImpl = fakeWeb(
      {
        title: "The Sharpest Lemon Tart | Easy Baking",
        description: `My favourite knife: https://knives.example/chef
Recipe here: https://kitchen.example/lemon-tart
Steak night: https://kitchen.example/steak`,
      },
      {
        "https://knives.example/chef": KNIFE_PAGE,
        "https://kitchen.example/lemon-tart": LEMON_TART_PAGE,
        "https://kitchen.example/steak": KNIFE_PAGE,
      },
    );
    const run = fakeAi({});
    const beforeAi = vi.fn(async () => {});

    const { recipe, sourceUrl } = await extractRecipeFromUrl({
      url: VIDEO_URL,
      fetch: fetchImpl,
      ai: { run } as unknown as Ai,
      beforeAi,
      youtubeApiKey: "test-key",
    });

    expect(sourceUrl).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(recipe.name).toBe("Sharp lemon tart");
    expect(recipe.ingredients.map((item) => item.name)).toEqual(["lemons", "caster sugar", "eggs"]);
    expect(run).not.toHaveBeenCalled();
    expect(beforeAi).not.toHaveBeenCalled();
    // The steak page is never fetched: the tart page matched first.
    expect(fetchImpl.mock.calls.map(([url]) => url)).not.toContain("https://kitchen.example/steak");
  });

  it("reads the recipe written in the description with the AI", async () => {
    const description = `Crispy, juicy and ready in 30 minutes.

INGREDIENTS
6 chicken thighs, skin on
1 tsp smoked paprika
Salt

Follow me https://instagram.com/somecook`;
    const fetchImpl = fakeWeb({ title: "Crispy Chicken Thighs 🔥 #shorts", description }, {});
    const run = fakeAi({
      name: "Crispy Chicken Thighs",
      description: "Crispy, juicy and ready in 30 minutes.",
      servings: null,
      ingredients: [
        { name: "chicken thighs", amount: 6, unit: null, notes: "skin on" },
        { name: "smoked paprika", amount: 1, unit: "tsp", notes: null },
        { name: "salt", amount: null, unit: null, notes: null },
      ],
      steps: [],
    });
    const beforeAi = vi.fn(async () => {});

    const { recipe, sourceUrl } = await extractRecipeFromUrl({
      url: VIDEO_URL,
      fetch: fetchImpl,
      ai: { run } as unknown as Ai,
      beforeAi,
      youtubeApiKey: "test-key",
    });

    expect(beforeAi).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
    const [, inputs] = run.mock.calls[0] as unknown as [
      string,
      { messages: Array<{ role: string; content: string }> },
    ];
    const user = inputs.messages[1].content;
    expect(user).toMatch(/<video>[\s\S]*Title: Crispy Chicken Thighs[\s\S]*6 chicken thighs/);
    expect(sourceUrl).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(recipe.name).toBe("Crispy Chicken Thighs");
    expect(recipe.ingredients).toHaveLength(3);
    expect(recipe.steps).toEqual([]);
  });

  it("says so when the description has no recipe", async () => {
    const fetchImpl = fakeWeb(
      {
        title: "What I eat in a week",
        description: "Thanks for watching! New videos every Sunday. Merch: https://shop.example",
      },
      {},
    );
    const run = fakeAi({
      name: "",
      description: null,
      servings: null,
      ingredients: [],
      steps: [],
    });

    await expect(
      extractRecipeFromUrl({
        url: VIDEO_URL,
        fetch: fetchImpl,
        ai: { run } as unknown as Ai,
        youtubeApiKey: "test-key",
      }),
    ).rejects.toThrow("description has no recipe");
  });

  it("explains that YouTube import needs setting up when there's no key", async () => {
    const fetchImpl = fakeWeb({ title: "x", description: "y" }, {});
    const error = await extractRecipeFromUrl({ url: VIDEO_URL, fetch: fetchImpl }).catch(
      (caught) => caught,
    );
    expect(error).toBeInstanceOf(RecipeUrlError);
    expect(error.message).toContain("isn't set up");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
