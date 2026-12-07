import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Loader2,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { useFetcherSuccessToast, useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { pantryPath } from "~/lib/pantry-path";
import { MAX_PHOTOS_PER_IMPORT } from "~/lib/photos";
import { formatRecipeSource } from "~/lib/recipe-source";
import { resizeImageFiles } from "~/lib/resize-image";
import { cn } from "~/lib/utils";

export type RecipePhoto = { id: string };

type AddPhotosData = { photosAdded?: number; error?: string };

/** How many page thumbnails show before the rest fold into a "+N" tile. */
const MAX_THUMBNAILS = 3;

function sourceHost(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}

/** "Original recipe", then the cookbook and page and the source site, or a hint when there's neither. */
export function OriginalRecipeLabel({
  link,
  book,
  page,
  hint,
}: {
  link?: string | null;
  book?: string | null;
  page?: string | null;
  hint?: string;
}) {
  const source = formatRecipeSource(book, page);
  return (
    <div className="min-w-0 text-sm leading-snug">
      <p className="font-semibold">Original recipe</p>
      {source ? (
        <p className="flex min-w-0 items-center gap-1 text-muted-foreground">
          <BookOpen aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{source}</span>
        </p>
      ) : null}
      {link ? (
        <a
          className="flex min-w-0 items-center gap-1 text-muted-foreground underline underline-offset-2 hover:text-foreground"
          href={link}
          rel="noreferrer"
          target="_blank"
        >
          <span className="truncate">{sourceHost(link)}</span>
          <ExternalLink aria-hidden className="size-3.5 shrink-0" />
        </a>
      ) : hint && !source ? (
        <p className="text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/**
 * Where the recipe came from: small page-photo thumbnails (from import or added later)
 * that open full screen, and the source link. Sits under the recipe's description.
 */
export function RecipeOriginalPhotos({
  pantryId,
  photos,
  link,
  book,
  page,
  readOnly = false,
}: {
  pantryId: string;
  photos: RecipePhoto[];
  link?: string | null;
  book?: string | null;
  page?: string | null;
  readOnly?: boolean;
}) {
  const { toast } = useToast();
  const inputId = useId();
  const fetcher = useFetcher<AddPhotosData>();
  const [preparing, setPreparing] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const busy = preparing || fetcher.state !== "idle";

  useFetcherSuccessToast(fetcher, (data) => {
    if (data.error) {
      toast({ title: "Original", message: data.error });
    } else if (data.photosAdded) {
      toast({
        title: "Original",
        message: data.photosAdded === 1 ? "Added 1 page" : `Added ${data.photosAdded} pages`,
      });
    }
  });

  async function addPhotos(fileList: FileList | null) {
    const files = Array.from(fileList ?? []).filter((file) => file.size > 0);
    if (files.length === 0) return;
    if (files.length > MAX_PHOTOS_PER_IMPORT) {
      toast({ title: "Original", message: `At most ${MAX_PHOTOS_PER_IMPORT} photos at once.` });
      return;
    }
    setPreparing(true);
    try {
      const resized = await resizeImageFiles(files);
      const formData = new FormData();
      formData.set("intent", "add-photos");
      for (const { file } of resized) formData.append("photos", file);
      await fetcher.submit(formData, { method: "post", encType: "multipart/form-data" });
    } catch (cause) {
      toast({
        title: "Original",
        message: cause instanceof Error ? cause.message : "Could not prepare photos.",
      });
    } finally {
      setPreparing(false);
    }
  }

  function photoSrc(photo: RecipePhoto) {
    return pantryPath(pantryId, `photos/${photo.id}`);
  }

  if (photos.length === 0 && !link && !formatRecipeSource(book, page) && readOnly) return null;

  const shown = photos.slice(0, MAX_THUMBNAILS);
  const hidden = photos.length - shown.length;
  const tileClass =
    "flex h-14 w-11 shrink-0 overflow-hidden rounded-md border border-border bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="flex items-center gap-3">
      {photos.length > 0 || !readOnly ? (
        <ul className="flex shrink-0 gap-1.5">
          {shown.map((photo, index) => (
            <li key={photo.id}>
              <button
                aria-label={`Open page ${index + 1} of ${photos.length}`}
                className={tileClass}
                onClick={() => setViewerIndex(index)}
                type="button"
              >
                <img
                  alt=""
                  className="size-full object-cover"
                  decoding="async"
                  loading="lazy"
                  src={photoSrc(photo)}
                />
              </button>
            </li>
          ))}
          {hidden > 0 ? (
            <li>
              <button
                aria-label={`Open page ${MAX_THUMBNAILS + 1} of ${photos.length}`}
                className={cn(tileClass, "items-center justify-center text-sm font-semibold")}
                onClick={() => setViewerIndex(MAX_THUMBNAILS)}
                type="button"
              >
                +{hidden}
              </button>
            </li>
          ) : null}
          {readOnly ? null : (
            <li>
              <label
                className={cn(
                  tileClass,
                  "cursor-pointer items-center justify-center border-dashed bg-transparent text-muted-foreground hover:border-primary/60 hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring",
                )}
                htmlFor={inputId}
              >
                {busy ? (
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                ) : (
                  <ImagePlus aria-hidden className="size-4" />
                )}
                <span className="sr-only">{busy ? "Adding page photos" : "Add a page photo"}</span>
              </label>
              <input
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy}
                id={inputId}
                multiple
                onChange={(event) => {
                  void addPhotos(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
                type="file"
              />
            </li>
          )}
        </ul>
      ) : null}

      <OriginalRecipeLabel
        book={book}
        hint={photos.length === 0 ? "Add a photo of the page to check against." : undefined}
        link={link}
        page={page}
      />

      {viewerIndex != null && photos.length > 0 ? (
        <PhotoViewer
          index={Math.min(viewerIndex, photos.length - 1)}
          onClose={() => setViewerIndex(null)}
          onIndexChange={setViewerIndex}
          srcs={photos.map(photoSrc)}
        />
      ) : null}
    </div>
  );
}

function PhotoViewer({
  srcs,
  index,
  onIndexChange,
  onClose,
}: {
  srcs: string[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStartX = useRef<number | null>(null);
  const hasPrev = index > 0;
  const hasNext = index < srcs.length - 1;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function go(delta: number) {
    const next = index + delta;
    if (next >= 0 && next < srcs.length) onIndexChange(next);
  }

  return (
    <dialog
      aria-label={`Page ${index + 1} of ${srcs.length}`}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/80"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") go(-1);
        if (event.key === "ArrowRight") go(1);
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        if (start == null) return;
        const dx = (event.changedTouches[0]?.clientX ?? start) - start;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      ref={dialogRef}
    >
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <p aria-live="polite" className="text-sm font-medium text-white/80">
            Page {index + 1} of {srcs.length}
          </p>
          <Button
            aria-label="Close"
            className="size-11 text-white hover:bg-white/10 hover:text-white [&_svg]:size-5"
            onClick={onClose}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center px-2">
          <img
            alt={`Page ${index + 1}`}
            className="max-h-full max-w-full object-contain"
            key={srcs[index]}
            src={srcs[index]}
          />
        </div>
        {srcs.length > 1 ? (
          <div className="flex items-center justify-between gap-3 px-3 py-3">
            <Button
              className="h-11 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              disabled={!hasPrev}
              onClick={() => go(-1)}
              type="button"
              variant="outline"
            >
              <ChevronLeft /> Previous
            </Button>
            <Button
              className="h-11 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              disabled={!hasNext}
              onClick={() => go(1)}
              type="button"
              variant="outline"
            >
              Next <ChevronRight />
            </Button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
