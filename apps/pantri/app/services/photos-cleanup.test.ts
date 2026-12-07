import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import { createPantriesService } from "~/services/pantries.service";
import { createPhotosService, PENDING_PHOTO_TTL_MS } from "~/services/photos.service";
import { createRecipesService } from "~/services/recipes.service";
import type { PantriContext } from "~/services/types";

// recipes.service reads the Worker env for share URLs; tests have no Worker runtime.
vi.mock("~/lib/context.server", () => ({
  getPantriEnv: () => ({ BETTER_AUTH_URL: "https://pantri.test" }),
  getWorkerEnv: () => ({}),
}));

const USER_ID = "user-1";
const PANTRY = "pantry-a";
const OTHER = "pantry-b";
const NOW = new Date("2026-12-05T12:00:00Z");

/** In-memory stand-in for the R2 calls the services make. */
function fakeBucket() {
  const objects = new Set<string>();
  const bucket = {
    async put(key: string) {
      objects.add(key);
    },
    async get(key: string) {
      if (!objects.has(key)) return null;
      return {
        arrayBuffer: async () => new ArrayBuffer(4),
        httpMetadata: { contentType: "image/jpeg" },
      };
    },
    async delete(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
    },
    async list({ prefix = "", cursor }: { prefix?: string; cursor?: string }) {
      const all = [...objects].filter((key) => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = all.slice(start, start + 2);
      const truncated = start + 2 < all.length;
      return {
        objects: page.map((key) => ({ key })),
        truncated,
        cursor: truncated ? String(start + 2) : undefined,
      };
    },
  };
  return { objects, bucket: bucket as unknown as R2Bucket };
}

const kv = { delete: async () => {} } as unknown as KVNamespace;

let db: Database;
let store: ReturnType<typeof fakeBucket>;

function context(pantryId = PANTRY): PantriContext {
  return { db, userId: USER_ID, pantryId, photosBucket: store.bucket, recipeShares: kv };
}

async function addPhoto(
  id: string,
  pantryId: string,
  recipeId: string | null,
  createdAt = NOW,
  kind: "page" | "dish" = "page",
) {
  const r2Key = `${pantryId}/${id}.jpg`;
  store.objects.add(r2Key);
  await db.insert(schema.recipePhotos).values({
    id,
    pantryId,
    recipeId,
    r2Key,
    kind,
    createdByUserId: USER_ID,
    createdAt,
    updatedAt: createdAt,
  });
}

async function photoIds() {
  const rows = await db.select({ id: schema.recipePhotos.id }).from(schema.recipePhotos);
  return rows.map((row) => row.id).sort();
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  await local
    .insert(schema.user)
    .values({ id: USER_ID, name: "Test", email: "test@example.com", emailVerified: true });
  await local.insert(schema.pantries).values([
    { id: PANTRY, name: "A" },
    { id: OTHER, name: "B" },
  ]);
  await local.insert(schema.pantryMembers).values([
    { pantryId: PANTRY, userId: USER_ID },
    { pantryId: OTHER, userId: USER_ID },
  ]);
  await local.insert(schema.recipes).values([
    { id: "dhal", pantryId: PANTRY, name: "Dhal" },
    { id: "soup", pantryId: PANTRY, name: "Soup" },
    { id: "stew", pantryId: OTHER, name: "Stew" },
  ]);
  db = local as unknown as Database;
  store = fakeBucket();
});

describe("deleting a recipe", () => {
  it("removes its photos and stored images, and nothing else", async () => {
    await addPhoto("p1", PANTRY, "dhal");
    await addPhoto("p2", PANTRY, "dhal");
    await addPhoto("p3", PANTRY, "soup");

    expect(await createRecipesService(context()).remove("dhal")).toBe(true);

    expect(await photoIds()).toEqual(["p3"]);
    expect([...store.objects]).toEqual([`${PANTRY}/p3.jpg`]);
  });
});

describe("listForRecipe", () => {
  it("returns only that recipe's photos in this pantry, oldest first", async () => {
    await addPhoto("second", PANTRY, "dhal", new Date(NOW.getTime() + 1000));
    await addPhoto("first", PANTRY, "dhal");
    await addPhoto("tied", PANTRY, "dhal", new Date(NOW.getTime() + 1000));
    await addPhoto("other-recipe", PANTRY, "soup");
    await addPhoto("pending", PANTRY, null);
    await addPhoto("cover", PANTRY, "dhal", NOW, "dish");

    const photos = await createPhotosService(context()).listForRecipe("dhal");
    expect(photos.map((photo) => photo.id)).toEqual(["first", "second", "tied"]);
    expect(await createPhotosService(context(OTHER)).listForRecipe("dhal")).toEqual([]);
  });
});

function jpeg(name = "dish.jpg") {
  return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], name, {
    type: "image/jpeg",
  });
}

describe("cover photos", () => {
  it("has no cover until a dish photo is set", async () => {
    await addPhoto("page", PANTRY, "dhal");
    expect(await createPhotosService(context()).getCover("dhal")).toBeNull();
  });

  it("sets a cover, replaces the old one, and leaves page photos alone", async () => {
    const photos = createPhotosService(context());
    await addPhoto("page", PANTRY, "dhal");
    await addPhoto("old-cover", PANTRY, "dhal", NOW, "dish");
    await addPhoto("soup-cover", PANTRY, "soup", NOW, "dish");

    const cover = await photos.setCover("dhal", jpeg());

    expect(cover).toMatchObject({ recipeId: "dhal", kind: "dish" });
    expect((await photos.getCover("dhal"))?.id).toBe(cover?.id);
    expect(await photoIds()).toEqual([cover?.id, "page", "soup-cover"].sort());
    expect(store.objects.has(`${PANTRY}/old-cover.jpg`)).toBe(false);
    expect((await photos.listForRecipe("dhal")).map((photo) => photo.id)).toEqual(["page"]);
  });

  it("stores the small copy beside the cover, and deletes both when replaced", async () => {
    const photos = createPhotosService(context());
    const first = await photos.setCover("dhal", jpeg(), jpeg("thumb.jpg"));
    const firstThumb = `${first?.r2Key.replace(/\.jpg$/, "")}-thumb`;
    expect(store.objects.has(firstThumb)).toBe(true);

    const second = await photos.setCover("dhal", jpeg());
    expect(second?.id).not.toBe(first?.id);
    expect(store.objects.has(first?.r2Key ?? "")).toBe(false);
    expect(store.objects.has(firstThumb)).toBe(false);
  });

  it("copies a cover from another pantry, small copy included", async () => {
    await addPhoto("shared", OTHER, "stew", NOW, "dish");
    store.objects.add(`${OTHER}/shared-thumb`);

    const copy = await createPhotosService(context()).copyCover("dhal", `${OTHER}/shared.jpg`);

    expect(copy).toMatchObject({ recipeId: "dhal", kind: "dish", pantryId: PANTRY });
    expect(copy?.r2Key.startsWith(`${PANTRY}/`)).toBe(true);
    expect(store.objects.has(copy?.r2Key ?? "")).toBe(true);
    expect(store.objects.has(`${copy?.r2Key.replace(/\.jpg$/, "")}-thumb`)).toBe(true);
    expect((await createPhotosService(context()).getCover("dhal"))?.id).toBe(copy?.id);
    // The original stays with its own recipe.
    expect(store.objects.has(`${OTHER}/shared.jpg`)).toBe(true);
  });

  it("copies nothing when the shared photo is gone", async () => {
    expect(await createPhotosService(context()).copyCover("dhal", `${OTHER}/gone.jpg`)).toBeNull();
    expect(await photoIds()).toEqual([]);
  });

  it("lists each recipe's cover for the recipes list, newest dish photo winning", async () => {
    await addPhoto("old", PANTRY, "dhal", NOW, "dish");
    await addPhoto("new", PANTRY, "dhal", new Date(NOW.getTime() + 1000), "dish");
    await addPhoto("page", PANTRY, "soup");
    await addPhoto("elsewhere", OTHER, "stew", NOW, "dish");

    const list = await createRecipesService(context()).list();
    expect(Object.fromEntries(list.map((recipe) => [recipe.id, recipe.coverPhotoId]))).toEqual({
      dhal: "new",
      soup: null,
    });
  });

  it("removes only the cover", async () => {
    const photos = createPhotosService(context());
    await addPhoto("page", PANTRY, "dhal");
    await addPhoto("cover", PANTRY, "dhal", NOW, "dish");

    expect(await photos.removeCover("dhal")).toBe(true);
    expect(await photos.removeCover("dhal")).toBe(false);
    expect(await photoIds()).toEqual(["page"]);
  });

  it("rejects files that aren't images", async () => {
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(createPhotosService(context()).setCover("dhal", text)).rejects.toThrow(
      /JPEG, PNG, and WebP/,
    );
  });
});

describe("purgeStale", () => {
  it("sweeps old pending uploads and photos of deleted recipes, keeping the rest", async () => {
    const old = new Date(NOW.getTime() - PENDING_PHOTO_TTL_MS - 1000);
    const fresh = new Date(NOW.getTime() - 60_000);
    await addPhoto("old-pending", PANTRY, null, old);
    await addPhoto("fresh-pending", PANTRY, null, fresh);
    await addPhoto("live", PANTRY, "soup", old);
    await addPhoto("orphan", PANTRY, "dhal", old);
    await addPhoto("other-pantry", OTHER, null, old);
    // Soft-deleted before this change, so its photo was left behind.
    await db.update(schema.recipes).set({ deletedAt: NOW }).where(eq(schema.recipes.id, "dhal"));

    expect(await createPhotosService(context()).purgeStale(NOW)).toBe(2);

    expect(await photoIds()).toEqual(["fresh-pending", "live", "other-pantry"]);
    expect(store.objects.has(`${PANTRY}/old-pending.jpg`)).toBe(false);
    expect(store.objects.has(`${PANTRY}/orphan.jpg`)).toBe(false);
    expect(store.objects.has(`${OTHER}/other-pantry.jpg`)).toBe(true);
  });
});

describe("deleting a pantry", () => {
  it("removes every stored image under the pantry, including already-orphaned ones", async () => {
    await addPhoto("p1", PANTRY, "dhal");
    await addPhoto("p2", PANTRY, null);
    store.objects.add(`${PANTRY}/left-behind.jpg`);
    await addPhoto("keep", OTHER, "stew");

    const pantries = createPantriesService({
      db,
      userId: USER_ID,
      recipeShares: kv,
      photosBucket: store.bucket,
    });
    expect(await pantries.remove(PANTRY)).toBe(true);

    expect([...store.objects]).toEqual([`${OTHER}/keep.jpg`]);
    expect(await photoIds()).toEqual(["keep"]);
  });
});
