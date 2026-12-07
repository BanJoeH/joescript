import { env } from "cloudflare:workers";

import { getSharedRecipe } from "~/lib/recipe-share";

import type { Route } from "./+types/share.$token.photo";

/**
 * A shared recipe's dish photo. Public while the recipe is shared: the key comes from the
 * share's stored copy, so unsharing (or removing the photo) stops it on the next request.
 */
export async function loader({ params }: Route.LoaderArgs) {
  const recipe = await getSharedRecipe(env.RECIPE_SHARES, params.token);
  const object = recipe?.coverKey ? await env.PHOTOS.get(recipe.coverKey) : null;
  if (!object) {
    throw new Response("Not found", { status: 404 });
  }

  const headers = new Headers({
    "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
    // Browser only, and short: the URL is versioned, but unsharing must not linger.
    "Cache-Control": "public, max-age=300",
    ETag: object.httpEtag,
  });
  return new Response(object.body, { headers });
}
