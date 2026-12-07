import { env } from "cloudflare:workers";
// Explicit workerd entry: Vite SSR otherwise resolves the node condition and
// evaluates `new URL("./wasm/...", import.meta.url)` which crashes every request.
import { CustomFont, ImageResponse } from "cf-workers-og/workerd/html";

import poppinsExtraBoldUrl from "~/assets/fonts/Poppins-ExtraBold.ttf?inline";
import poppinsSemiBoldUrl from "~/assets/fonts/Poppins-SemiBold.ttf?inline";
import { pngToJpeg } from "~/lib/og-jpeg.server";
import { photoThumbKey } from "~/lib/photos.server";
import { getSharedRecipe, SHARE_OG_IMAGE_HEIGHT, SHARE_OG_IMAGE_WIDTH } from "~/lib/recipe-share";
import { buildShareOgHtml } from "~/lib/recipe-share-og";

import type { Route } from "./+types/share.$token.og.png";

/** Browser 5m; edge 24h. URL is versioned with ?v=updatedAt so renames bust cache. */
const OG_CACHE_CONTROL = "public, max-age=300, s-maxage=86400";

let fontsPromise: Promise<CustomFont[]> | null = null;

async function loadOgFonts(): Promise<CustomFont[]> {
  fontsPromise ??= Promise.all([
    fetch(poppinsSemiBoldUrl).then((response) => {
      if (!response.ok) throw new Error("Failed to load Poppins SemiBold");
      return response.arrayBuffer();
    }),
    fetch(poppinsExtraBoldUrl).then((response) => {
      if (!response.ok) throw new Error("Failed to load Poppins ExtraBold");
      return response.arrayBuffer();
    }),
  ]).then(([semiBold, extraBold]) => [
    new CustomFont("Poppins", semiBold, { weight: 600 }),
    new CustomFont("Poppins", extraBold, { weight: 800 }),
  ]);
  return fontsPromise;
}

/**
 * The dish photo as a data URI, from its 800px copy so the render never decodes the
 * full-size photo. Covers saved before small copies existed fall back to the full one.
 * Null (the plain card) when there's no photo or it can't be read.
 */
async function coverDataUri(coverKey: string | null | undefined): Promise<string | null> {
  if (!coverKey) return null;
  try {
    const object =
      (await env.PHOTOS.get(photoThumbKey(coverKey))) ?? (await env.PHOTOS.get(coverKey));
    if (!object) return null;
    const contentType = object.httpMetadata?.contentType ?? "image/jpeg";
    const bytes = new Uint8Array(await object.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${contentType};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

export async function loader({ params }: Route.LoaderArgs) {
  const recipe = await getSharedRecipe(env.RECIPE_SHARES, params.token);
  if (!recipe) {
    throw new Response("Not found", { status: 404 });
  }

  const host = new URL(env.BETTER_AUTH_URL).host;
  const [fonts, photoSrc] = await Promise.all([loadOgFonts(), coverDataUri(recipe.coverKey)]);
  const html = buildShareOgHtml({
    host,
    recipeName: recipe.name,
    description: recipe.description,
    photoSrc,
  });

  const response = await ImageResponse.create(html, {
    width: SHARE_OG_IMAGE_WIDTH,
    height: SHARE_OG_IMAGE_HEIGHT,
    fonts,
    headers: {
      "Cache-Control": OG_CACHE_CONTROL,
    },
  });
  if (!photoSrc || !response.ok) return response;

  // A photo makes the PNG several times too big for WhatsApp's preview, so send JPEG.
  // The address keeps its .png name; the Content-Type says what it is.
  const png = await response.arrayBuffer();
  try {
    const jpeg = await pngToJpeg(png);
    return new Response(jpeg, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": OG_CACHE_CONTROL },
    });
  } catch (error) {
    console.error("Could not convert the share image to JPEG", error);
    return new Response(png, {
      headers: { "Content-Type": "image/png", "Cache-Control": OG_CACHE_CONTROL },
    });
  }
}
