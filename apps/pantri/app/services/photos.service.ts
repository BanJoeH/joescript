import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { recipePhotos, recipes } from "~/db/schema";
import type { Database } from "~/lib/db.server";
import {
  ALLOWED_PHOTO_CONTENT_TYPES,
  assertPhotoSize,
  buildPhotoStorageKey,
  extensionForContentType,
  MAX_PHOTOS_PER_IMPORT,
  photoThumbKey,
  sniffPhotoContentType,
} from "~/lib/photos.server";
import type { PantriContext } from "~/services/types";
import { newId } from "~/services/types";

export type RecipePhotoKind = "page" | "dish";

export type RecipePhotoRecord = {
  id: string;
  pantryId: string;
  recipeId: string | null;
  r2Key: string;
  kind: RecipePhotoKind;
  createdAt: Date;
};

function toRecord(row: typeof recipePhotos.$inferSelect): RecipePhotoRecord {
  return {
    id: row.id,
    pantryId: row.pantryId,
    recipeId: row.recipeId,
    r2Key: row.r2Key,
    kind: row.kind,
    createdAt: row.createdAt,
  };
}

/** Import photos nobody turned into a recipe are swept after this long. */
export const PENDING_PHOTO_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/** R2 accepts at most 1000 keys per delete call. */
const R2_DELETE_BATCH = 1000;

async function deleteObjects(bucket: R2Bucket, keys: string[]) {
  for (let i = 0; i < keys.length; i += R2_DELETE_BATCH) {
    await bucket.delete(keys.slice(i, i + R2_DELETE_BATCH));
  }
}

/**
 * Delete every R2 object under `prefix`, including ones whose rows are already gone.
 * Re-lists from the start after each batch rather than following a cursor, since
 * the batch just deleted would otherwise shift what the cursor points at.
 */
export async function deleteObjectsWithPrefix(bucket: R2Bucket, prefix: string) {
  for (let round = 0; round < 1000; round++) {
    const page = await bucket.list({ prefix });
    if (page.objects.length === 0) return;
    await deleteObjects(
      bucket,
      page.objects.map((object) => object.key),
    );
  }
  throw new Error(`Gave up clearing photos under ${prefix}`);
}

/**
 * Delete photo rows and their R2 objects, including any small copy (deleting a key that
 * isn't there is a no-op). Objects go first so a failure leaves rows to retry from.
 */
async function deletePhotoRows(
  db: Database,
  bucket: R2Bucket,
  rows: Array<{ id: string; r2Key: string }>,
) {
  if (rows.length === 0) return 0;
  await deleteObjects(
    bucket,
    rows.flatMap((row) => [row.r2Key, photoThumbKey(row.r2Key)]),
  );
  const ids = rows.map((row) => row.id);
  for (let i = 0; i < ids.length; i += 500) {
    await db.delete(recipePhotos).where(inArray(recipePhotos.id, ids.slice(i, i + 500)));
  }
  return rows.length;
}

/** Remove every photo attached to a recipe (rows and stored images). */
export async function deleteRecipePhotos(
  db: Database,
  bucket: R2Bucket,
  pantryId: string,
  recipeId: string,
) {
  const rows = await db
    .select({ id: recipePhotos.id, r2Key: recipePhotos.r2Key })
    .from(recipePhotos)
    .where(and(eq(recipePhotos.pantryId, pantryId), eq(recipePhotos.recipeId, recipeId)));
  return deletePhotoRows(db, bucket, rows);
}

/** A recipe's cover: its newest photo of the cooked dish. */
export async function findRecipeCover(db: Database, pantryId: string, recipeId: string) {
  const [row] = await db
    .select()
    .from(recipePhotos)
    .where(
      and(
        eq(recipePhotos.pantryId, pantryId),
        eq(recipePhotos.recipeId, recipeId),
        eq(recipePhotos.kind, "dish"),
      ),
    )
    .orderBy(desc(recipePhotos.createdAt), desc(sql`rowid`))
    .limit(1);
  return row ? toRecord(row) : null;
}

/** Each recipe's cover photo id in the pantry (the newest dish photo wins). */
export async function listRecipeCoverIds(db: Database, pantryId: string) {
  const rows = await db
    .select({ id: recipePhotos.id, recipeId: recipePhotos.recipeId })
    .from(recipePhotos)
    .where(and(eq(recipePhotos.pantryId, pantryId), eq(recipePhotos.kind, "dish")))
    .orderBy(asc(recipePhotos.createdAt), sql`rowid`);
  const covers = new Map<string, string>();
  for (const row of rows) {
    if (row.recipeId) covers.set(row.recipeId, row.id);
  }
  return covers;
}

/** Checks a file is a photo we accept and returns its real content type. */
async function photoContentType(file: File) {
  assertPhotoSize(file.size);
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const sniffedType = sniffPhotoContentType(header);
  if (!sniffedType || !ALLOWED_PHOTO_CONTENT_TYPES.includes(sniffedType)) {
    throw new Error("Only JPEG, PNG, and WebP images are supported.");
  }
  return sniffedType;
}

export function createPhotosService({ db, userId, pantryId, photosBucket }: PantriContext) {
  return {
    async upload(files: File[], kind: RecipePhotoKind = "page"): Promise<RecipePhotoRecord[]> {
      const usable = files.filter((file) => file.size > 0);
      if (usable.length === 0) {
        return [];
      }

      if (usable.length > MAX_PHOTOS_PER_IMPORT) {
        throw new Error(`At most ${MAX_PHOTOS_PER_IMPORT} photos at once.`);
      }

      const created: RecipePhotoRecord[] = [];

      for (const file of usable) assertPhotoSize(file.size);

      for (const file of usable) {
        const sniffedType = await photoContentType(file);
        const id = newId();
        const ext = extensionForContentType(sniffedType);
        const r2Key = buildPhotoStorageKey(pantryId, id, ext);
        const now = new Date();

        await photosBucket.put(r2Key, file.stream(), {
          httpMetadata: { contentType: sniffedType },
        });

        try {
          await db.insert(recipePhotos).values({
            id,
            pantryId,
            recipeId: null,
            r2Key,
            kind,
            createdByUserId: userId,
            createdAt: now,
            updatedAt: now,
          });
        } catch (error) {
          await photosBucket.delete(r2Key);
          throw error;
        }

        created.push({ id, pantryId, recipeId: null, r2Key, kind, createdAt: now });
      }

      return created;
    },

    async get(photoId: string): Promise<RecipePhotoRecord | null> {
      const [row] = await db
        .select()
        .from(recipePhotos)
        .where(and(eq(recipePhotos.id, photoId), eq(recipePhotos.pantryId, pantryId)))
        .limit(1);

      return row ? toRecord(row) : null;
    },

    async listByIds(photoIds: string[]): Promise<RecipePhotoRecord[]> {
      if (photoIds.length === 0) return [];
      const rows = await db
        .select()
        .from(recipePhotos)
        .where(eq(recipePhotos.pantryId, pantryId))
        .orderBy(desc(recipePhotos.createdAt));

      const byId = new Map(rows.map((row) => [row.id, toRecord(row)]));
      return photoIds
        .map((id) => byId.get(id))
        .filter((record): record is RecipePhotoRecord => Boolean(record));
    },

    async listPending(): Promise<RecipePhotoRecord[]> {
      const rows = await db
        .select()
        .from(recipePhotos)
        .where(and(eq(recipePhotos.pantryId, pantryId), isNull(recipePhotos.recipeId)))
        .orderBy(desc(recipePhotos.createdAt));

      return rows.map(toRecord);
    },

    /** A recipe's page photos, in the order they were uploaded. */
    async listForRecipe(recipeId: string): Promise<RecipePhotoRecord[]> {
      const rows = await db
        .select()
        .from(recipePhotos)
        .where(
          and(
            eq(recipePhotos.pantryId, pantryId),
            eq(recipePhotos.recipeId, recipeId),
            eq(recipePhotos.kind, "page"),
          ),
        )
        .orderBy(asc(recipePhotos.createdAt), sql`rowid`);

      return rows.map(toRecord);
    },

    /** The recipe's cover: its newest photo of the cooked dish, if it has one. */
    getCover(recipeId: string): Promise<RecipePhotoRecord | null> {
      return findRecipeCover(db, pantryId, recipeId);
    },

    /**
     * Make `file` the recipe's cover, with `thumb` as its small copy. A recipe keeps one
     * dish photo, so the one it replaces is deleted once the new one is stored.
     */
    async setCover(
      recipeId: string,
      file: File,
      thumb?: File | null,
    ): Promise<RecipePhotoRecord | null> {
      const thumbType = thumb && thumb.size > 0 ? await photoContentType(thumb) : null;
      const [uploaded] = await this.upload([file], "dish");
      if (!uploaded) return null;
      if (thumb && thumbType) {
        await photosBucket.put(photoThumbKey(uploaded.r2Key), thumb.stream(), {
          httpMetadata: { contentType: thumbType },
        });
      }
      await this.attachToRecipe([uploaded.id], recipeId);
      const older = await db
        .select({ id: recipePhotos.id, r2Key: recipePhotos.r2Key })
        .from(recipePhotos)
        .where(
          and(
            eq(recipePhotos.pantryId, pantryId),
            eq(recipePhotos.recipeId, recipeId),
            eq(recipePhotos.kind, "dish"),
          ),
        );
      await deletePhotoRows(
        db,
        photosBucket,
        older.filter((row) => row.id !== uploaded.id),
      );
      return { ...uploaded, recipeId };
    },

    /**
     * Give the recipe a copy of a cover stored elsewhere (a shared recipe's, when someone
     * adds it to their pantry), small copy included. Null when the source is gone.
     */
    async copyCover(recipeId: string, sourceKey: string): Promise<RecipePhotoRecord | null> {
      const source = await photosBucket.get(sourceKey);
      if (!source) return null;
      const contentType = ALLOWED_PHOTO_CONTENT_TYPES.find(
        (type) => type === source.httpMetadata?.contentType,
      );
      if (!contentType) return null;

      const id = newId();
      const r2Key = buildPhotoStorageKey(pantryId, id, extensionForContentType(contentType));
      await photosBucket.put(r2Key, await source.arrayBuffer(), { httpMetadata: { contentType } });
      const thumb = await photosBucket.get(photoThumbKey(sourceKey));
      if (thumb) {
        await photosBucket.put(photoThumbKey(r2Key), await thumb.arrayBuffer(), {
          httpMetadata: thumb.httpMetadata,
        });
      }

      const now = new Date();
      try {
        await db.insert(recipePhotos).values({
          id,
          pantryId,
          recipeId,
          r2Key,
          kind: "dish",
          createdByUserId: userId,
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        await deleteObjects(photosBucket, [r2Key, photoThumbKey(r2Key)]);
        throw error;
      }
      return { id, pantryId, recipeId, r2Key, kind: "dish", createdAt: now };
    },

    /** Remove the recipe's cover. Returns false when it had none. */
    async removeCover(recipeId: string): Promise<boolean> {
      const rows = await db
        .select({ id: recipePhotos.id, r2Key: recipePhotos.r2Key })
        .from(recipePhotos)
        .where(
          and(
            eq(recipePhotos.pantryId, pantryId),
            eq(recipePhotos.recipeId, recipeId),
            eq(recipePhotos.kind, "dish"),
          ),
        );
      return (await deletePhotoRows(db, photosBucket, rows)) > 0;
    },

    async attachToRecipe(photoIds: string[], recipeId: string): Promise<void> {
      for (const photoId of photoIds) {
        await db
          .update(recipePhotos)
          .set({ recipeId, updatedAt: new Date() })
          .where(and(eq(recipePhotos.id, photoId), eq(recipePhotos.pantryId, pantryId)));
      }
    },

    /** The stored image; `small` prefers the cover's 800px copy when it has one. */
    async getObject(photoId: string, { small = false }: { small?: boolean } = {}) {
      const photo = await this.get(photoId);
      if (!photo) return null;

      const object =
        (small ? await photosBucket.get(photoThumbKey(photo.r2Key)) : null) ??
        (await photosBucket.get(photo.r2Key));
      if (!object) return null;

      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
        etag: object.etag,
      };
    },

    /**
     * Sweep this pantry's photos that can no longer be reached: import uploads
     * left pending past the TTL, and photos of recipes that were deleted.
     */
    async purgeStale(now: Date = new Date()): Promise<number> {
      const cutoff = new Date(now.getTime() - PENDING_PHOTO_TTL_MS);
      const rows = await db
        .select({ id: recipePhotos.id, r2Key: recipePhotos.r2Key })
        .from(recipePhotos)
        .leftJoin(recipes, eq(recipePhotos.recipeId, recipes.id))
        .where(
          and(
            eq(recipePhotos.pantryId, pantryId),
            or(
              and(isNull(recipePhotos.recipeId), lt(recipePhotos.createdAt, cutoff)),
              isNotNull(recipes.deletedAt),
            ),
          ),
        );
      return deletePhotoRows(db, photosBucket, rows);
    },

    async remove(photoId: string): Promise<boolean> {
      const photo = await this.get(photoId);
      if (!photo) return false;

      await db.delete(recipePhotos).where(eq(recipePhotos.id, photoId));
      await photosBucket.delete(photo.r2Key);
      return true;
    },
  };
}

export type PhotosService = ReturnType<typeof createPhotosService>;
