import type { MediaAsset } from "~/content/work.server";

export function MediaFrame({
  media,
  priority = false,
  framed = true,
  variant = "full",
  sizes = "(min-width: 1168px) 1120px, 100vw",
}: {
  media: MediaAsset;
  priority?: boolean;
  framed?: boolean;
  /** `card` uses the tighter crop when there is one, in a fixed 16:10 frame. */
  variant?: "full" | "card";
  sizes?: string;
}) {
  const image = variant === "card" && media.card ? media.card : media;
  const classes = [
    "media-frame",
    framed ? "border border-line" : "",
    variant === "card" ? "media-frame-card" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <figure className={classes}>
      <img
        src={image.src}
        srcSet={image.srcSet}
        sizes={image.srcSet ? sizes : undefined}
        alt={image.alt}
        width={image.width}
        height={image.height}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
      />
    </figure>
  );
}
