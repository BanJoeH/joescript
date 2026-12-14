import { describe, expect, it, vi } from "vitest";

import { type RecipePageFetch, RecipeUrlError } from "~/lib/recipe-url";
import {
  fetchYouTubeVideo,
  parseYouTubeVideoId,
  recipeLinksInDescription,
  recipeMatchesVideo,
  youTubeWatchUrl,
} from "~/lib/youtube";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeVideoId", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `youtube.com/watch?v=${ID}`,
  ])("reads %s", (url) => {
    expect(parseYouTubeVideoId(url)).toBe(ID);
  });

  it.each([
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/@somechannel",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/playlist?list=PL123",
    "not a link",
  ])("ignores %s", (url) => {
    expect(parseYouTubeVideoId(url)).toBeNull();
  });

  it("builds the watch link", () => {
    expect(youTubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  });
});

describe("recipeLinksInDescription", () => {
  it("keeps recipe pages and drops social, shop and support links", () => {
    const description = `Full recipe: https://www.example-kitchen.com/recipes/lemon-tart.
Follow me https://instagram.com/somecook and https://www.tiktok.com/@somecook
My knives: https://amzn.to/abc123
Support: https://www.patreon.com/somecook
More videos https://youtube.com/@somecook
Blog https://example-kitchen.com/about`;
    expect(recipeLinksInDescription(description)).toEqual([
      "https://www.example-kitchen.com/recipes/lemon-tart",
      "https://example-kitchen.com/about",
    ]);
  });

  it("keeps at most three links", () => {
    const description = [1, 2, 3, 4, 5].map((n) => `https://site${n}.example/r`).join("\n");
    expect(recipeLinksInDescription(description)).toHaveLength(3);
  });
});

describe("recipeMatchesVideo", () => {
  it("matches titles that name the same dish", () => {
    expect(
      recipeMatchesVideo("Crispy chicken thighs", "The BEST Crispy Chicken Thighs | Easy Dinner"),
    ).toBe(true);
    expect(recipeMatchesVideo("Spinach lasagne", "How to make lasagnes")).toBe(true);
    expect(recipeMatchesVideo("Roast tomato soup", "Roasted tomatoes, 3 ways")).toBe(true);
  });

  it("rejects pages about something else", () => {
    expect(recipeMatchesVideo("Lemon tart", "Crispy Chicken Thighs")).toBe(false);
    expect(recipeMatchesVideo("The best easy recipe", "My best easy recipe")).toBe(false);
  });
});

describe("fetchYouTubeVideo", () => {
  const jsonResponse = (body: unknown, status = 200) =>
    vi.fn<RecipePageFetch>(async () => ({
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers({ "Content-Type": "application/json" }),
      arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer,
    }));

  it("reads title, channel and description", async () => {
    const fetchImpl = jsonResponse({
      items: [
        {
          snippet: {
            title: "Lemon tart",
            channelTitle: "Some Cook",
            description: "Ingredients: lemons",
          },
        },
      ],
    });
    const video = await fetchYouTubeVideo(ID, { apiKey: "test-key", fetch: fetchImpl });
    expect(video).toEqual({
      id: ID,
      title: "Lemon tart",
      channel: "Some Cook",
      description: "Ingredients: lemons",
    });
    const [url] = fetchImpl.mock.calls[0];
    expect(url).toContain("googleapis.com/youtube/v3/videos");
    expect(url).toContain(`id=${ID}`);
  });

  it("explains a missing key, a missing video and an API error", async () => {
    await expect(fetchYouTubeVideo(ID, { fetch: jsonResponse({}) })).rejects.toThrow(
      "isn't set up",
    );
    await expect(
      fetchYouTubeVideo(ID, { apiKey: "k", fetch: jsonResponse({ items: [] }) }),
    ).rejects.toThrow("private or removed");
    await expect(
      fetchYouTubeVideo(ID, { apiKey: "k", fetch: jsonResponse({}, 403) }),
    ).rejects.toBeInstanceOf(RecipeUrlError);
  });
});
