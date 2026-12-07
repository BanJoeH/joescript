import { getPantriEnv } from "~/lib/context.server";
import { requirePantriService } from "~/services";

import type { Route } from "./+types/pantry.photos.$photoId";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  // ?size=small: the 800px copy covers keep for list tiles.
  const small = new URL(request.url).searchParams.get("size") === "small";
  const object = await pantri.photos.getObject(params.photoId, { small });

  if (!object?.body) {
    throw new Response("Photo not found", { status: 404 });
  }

  const headers = new Headers({
    "Content-Type": object.contentType,
    "Cache-Control": "private, max-age=3600",
  });

  if (object.etag) {
    headers.set("ETag", object.etag);
  }

  return new Response(object.body, { headers });
}
