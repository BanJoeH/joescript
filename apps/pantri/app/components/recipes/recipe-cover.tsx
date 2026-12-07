import { Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { useFetcherSuccessToast, useToast } from "~/components/toast";
import { pantryPath } from "~/lib/pantry-path";
import { resizeImageFile } from "~/lib/resize-image";
import { cn } from "~/lib/utils";

export type RecipeCoverPhoto = { id: string };

/** Long edge of the small copy the share preview and list tiles use. */
const COVER_THUMB_SIZE = 800;

type CoverActionData = { coverSet?: true; coverRemoved?: true; error?: string };

/**
 * The recipe's cover photo (a shot of the cooked dish): choosing, replacing and removing
 * it. While a new photo uploads the local copy shows straight away, and a removal hides
 * the cover at once.
 */
export function useRecipeCover({
  pantryId,
  cover,
  recipeName,
}: {
  pantryId: string;
  cover: RecipeCoverPhoto | null;
  recipeName: string;
}) {
  const { toast } = useToast();
  const fetcher = useFetcher<CoverActionData>();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const busy = preparing || fetcher.state !== "idle";
  const removing = fetcher.formData?.get("intent") === "remove-cover";

  useFetcherSuccessToast(fetcher, (data) => {
    if (data.error) toast({ title: recipeName, message: data.error });
  });

  // Drop the local preview once the saved photo has loaded in its place (or saving failed).
  useEffect(() => {
    if (!preview || busy) return;
    const url = preview;
    const timer = window.setTimeout(() => {
      setPreview(null);
      URL.revokeObjectURL(url);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [preview, busy]);

  async function upload(file: File | undefined) {
    if (!file || file.size === 0) return;
    setPreparing(true);
    try {
      const [{ file: resized }, { file: thumb }] = await Promise.all([
        resizeImageFile(file),
        resizeImageFile(file, COVER_THUMB_SIZE),
      ]);
      setPreview(URL.createObjectURL(resized));
      const formData = new FormData();
      formData.set("intent", "set-cover");
      formData.set("photo", resized);
      formData.set("thumb", thumb);
      await fetcher.submit(formData, { method: "post", encType: "multipart/form-data" });
    } catch (cause) {
      toast({
        title: recipeName,
        message: cause instanceof Error ? cause.message : "Could not prepare the photo.",
      });
    } finally {
      setPreparing(false);
    }
  }

  const savedSrc = cover && !removing ? pantryPath(pantryId, `photos/${cover.id}`) : null;

  return {
    /** What to show: the photo being uploaded, else the saved cover. */
    src: preview ?? savedSrc,
    savedSrc,
    uploading: busy && !removing,
    hasCover: Boolean(savedSrc || preview),
    choose: () => inputRef.current?.click(),
    remove: () => fetcher.submit({ intent: "remove-cover" }, { method: "post" }),
    input: (
      <input
        accept="image/jpeg,image/png,image/webp"
        aria-hidden
        className="hidden"
        disabled={busy}
        onChange={(event) => {
          void upload(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
        ref={inputRef}
        tabIndex={-1}
        type="file"
      />
    ),
  };
}

/** The cover across the top of the recipe. Renders nothing without one. */
export function RecipeCoverImage({
  src,
  savedSrc,
  uploading,
  className,
  children,
}: {
  src: string | null;
  savedSrc?: string | null;
  uploading?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  if (!src) return null;

  return (
    <div
      className={cn(
        "relative aspect-[3/2] w-full overflow-hidden rounded-2xl border border-border bg-card sm:aspect-[2/1] lg:aspect-auto lg:h-72",
        className,
      )}
    >
      {/* The saved photo loads under the local preview, so swapping them doesn't flash. */}
      {savedSrc && savedSrc !== src && !uploading ? (
        <img alt="" className="absolute inset-0 size-full object-cover" src={savedSrc} />
      ) : null}
      <img
        alt="The finished dish"
        className={cn(
          "relative size-full object-cover transition-opacity",
          uploading && "opacity-60",
        )}
        decoding="async"
        src={src}
      />
      {uploading ? (
        <span className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-background/85 px-3 py-1.5 text-xs font-semibold backdrop-blur">
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
          Saving photo…
        </span>
      ) : null}
      {children}
    </div>
  );
}
