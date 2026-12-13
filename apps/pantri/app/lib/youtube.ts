import { type RecipePageFetch, RecipeUrlError, readBodyWithLimit } from "~/lib/recipe-url";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/**
 * The video id of a YouTube link (watch, youtu.be, Shorts, live or embed),
 * or null for anything else.
 */
export function parseYouTubeVideoId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be" || host === "www.youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    const [first, second] = url.pathname.split("/").filter(Boolean);
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "shorts" || first === "live" || first === "embed" || first === "v") {
      id = second ?? null;
    }
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

export function youTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export type YouTubeVideo = {
  id: string;
  title: string;
  channel: string;
  description: string;
};

const API_TIMEOUT_MS = 10_000;
const MAX_API_BYTES = 500_000;

/** A video's title, channel and description, from the YouTube Data API. */
export async function fetchYouTubeVideo(
  videoId: string,
  options: { apiKey?: string; fetch?: RecipePageFetch },
): Promise<YouTubeVideo> {
  if (!options.apiKey) {
    throw new RecipeUrlError("YouTube import isn't set up yet.");
  }
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", options.apiKey);

  const doFetch = options.fetch ?? (fetch as RecipePageFetch);
  let response: Awaited<ReturnType<RecipePageFetch>>;
  try {
    response = await doFetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    throw new RecipeUrlError("Couldn't reach YouTube. Try again in a moment.");
  }
  if (!response.ok) {
    // 403 is a bad or over-quota key; neither is the user's to fix.
    throw new RecipeUrlError("Couldn't read that video from YouTube right now.");
  }

  const body = JSON.parse(
    new TextDecoder().decode(await readBodyWithLimit(response, MAX_API_BYTES)),
  );
  const snippet = (body as { items?: Array<{ snippet?: Record<string, unknown> }> }).items?.[0]
    ?.snippet;
  if (!snippet) {
    throw new RecipeUrlError("Couldn't find that video. It may be private or removed.");
  }
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    id: videoId,
    title: text(snippet.title),
    channel: text(snippet.channelTitle),
    description: text(snippet.description),
  };
}

/** Sites a recipe video's description links to that never hold the recipe itself. */
const NOT_RECIPE_HOSTS = [
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "tiktok.com",
  "facebook.com",
  "fb.com",
  "twitter.com",
  "x.com",
  "threads.net",
  "pinterest.com",
  "pin.it",
  "patreon.com",
  "amazon.com",
  "amazon.co.uk",
  "amzn.to",
  "amzn.eu",
  "spotify.com",
  "apple.com",
  "linktr.ee",
  "discord.gg",
  "twitch.tv",
  "snapchat.com",
  "ko-fi.com",
  "buymeacoffee.com",
];

const MAX_LINKS = 3;

/**
 * Links in a video description that might be the recipe's web page, in the
 * order they appear: social, shop and support links are left out.
 */
export function recipeLinksInDescription(description: string): string[] {
  const links: string[] = [];
  for (const match of description.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const raw = match[0].replace(/[.,!?;:]+$/, "");
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (NOT_RECIPE_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) {
      continue;
    }
    if (!links.includes(url.toString())) links.push(url.toString());
    if (links.length === MAX_LINKS) break;
  }
  return links;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "the",
  "of",
  "with",
  "in",
  "on",
  "for",
  "to",
  "my",
  "best",
  "easy",
  "quick",
  "recipe",
  "recipes",
  "how",
  "make",
  "homemade",
  "minute",
  "minutes",
]);

/** Rough singular, so "tomatoes" matches "tomato" and "lasagnes" matches "lasagne". */
function singular(word: string): string {
  if (word.endsWith("oes")) return word.slice(0, -2);
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function keyWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .map(singular)
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word)),
  );
}

/**
 * Whether a linked page's recipe is the one in the video: their titles share
 * a word that names the dish. Keeps a link to the channel's knife shop or
 * to an unrelated recipe from being imported instead.
 */
export function recipeMatchesVideo(recipeName: string, videoTitle: string): boolean {
  const video = keyWords(videoTitle);
  for (const word of keyWords(recipeName)) {
    if (video.has(word)) return true;
  }
  return false;
}
