import { capitalizeFirst } from "./display-case";

/** Pantri mark path (viewBox 0 0 283 309). */
const PANTRI_MARK_PATH =
  "M141 7.05c2.47-.04 6.53.52 9 1.25s23.85 12.5 47.5 26.16 47.72 27.63 53.5 31.06c6.22 3.69 12.04 8.01 14.29 10.6 2.08 2.41 4.67 6.74 5.75 9.63 1.88 5.05 1.95 7.77 1.46 135.75l-2.25 4.25c-1.24 2.34-3.94 5.94-6 8-2.07 2.07-16.95 11.43-33.25 20.93-16.22 9.44-39.63 23.11-52 30.37-12.38 7.27-24.3 13.87-26.5 14.68-2.2.82-7.15 1.48-11 1.47s-8.35-.53-10-1.17c-1.65-.63-26.34-14.74-54.86-31.34S22.76 236.7 20.29 234.5c-2.46-2.2-5.68-6.47-9.79-15v-130l2.7-5.5c1.49-3.03 4.64-7.38 7-9.69 2.52-2.44 15.5-10.69 31.3-19.87 14.85-8.63 38.25-22.24 52-30.24s26.8-15.12 29-15.81 6.03-1.29 8.5-1.34M97 39.17C78.57 49.9 55.88 63.14 46.56 68.59S28.28 79.85 26.64 81.5c-1.63 1.65-3.79 4.8-4.78 7-1.69 3.72-1.82 8.28-1.85 65-.03 51.63.2 61.69 1.47 65.5.82 2.47 3.19 6.16 5.26 8.18s14.67 10.01 28.01 17.75S79.59 259 80.3 259c.72 0 1.85-.56 2.52-1.25.93-.96 1.2-20.88 1.15-86.75-.05-68.72.2-85.75 1.24-86.76 1-.98 10.29-1.19 41.79-.97l40.5.28c12.4 4.17 18.25 6.79 21 8.51s6.71 4.78 8.8 6.79 5.11 5.68 6.71 8.15 3.86 7.2 5.02 10.5c1.29 3.66 2.33 9.71 2.67 15.5.35 5.85.07 12.38-.73 17-.77 4.51-2.71 10.29-4.85 14.5-2.12 4.19-5.87 9.31-9.34 12.75-4 3.98-8.32 6.96-14.03 9.68-4.54 2.17-11.74 4.64-16 5.5-5.28 1.07-13.33 1.57-25.25 1.57-16.17 0-17.65.15-19.5 2-1.94 1.94-2 3.31-1.96 43.75l.04 41.75c4.98 4.7 9.01 7.06 12.17 8.28s7.21 2.23 9 2.24 5.28-.69 7.75-1.57c2.47-.87 19.12-10.16 37-20.65 17.87-10.48 39.47-23.13 48-28.09 8.53-4.97 17.46-10.42 19.86-12.12 2.39-1.7 5.54-5.12 7-7.59l2.64-4.5c.51-113.95.35-121.64-1.09-126.5-1.14-3.86-2.86-6.71-5.77-9.56-2.64-2.59-22.29-14.55-54.14-32.94C175 32.61 150.93 19.04 149 18.35s-5.3-1.26-7.5-1.26-5.57.58-7.5 1.28c-1.93.71-18.57 10.07-37 20.8m22.79 99.41c.13 17.68.35 20.11 1.93 21.64 1.52 1.48 3.96 1.73 16.78 1.76 10.32.03 16.56-.42 20-1.43 2.75-.8 6.8-2.97 9-4.82a19.26 19.26 0 0 0 5.76-8.29c.97-2.72 1.76-7.19 1.76-9.94 0-3.27-.84-6.73-2.43-10-1.48-3.03-3.95-6.03-6.27-7.62-2.1-1.44-5.62-3.12-7.82-3.74s-11.02-1.13-19.6-1.13c-13.79-.01-15.82.2-17.43 1.82-1.66 1.66-1.82 3.67-1.68 21.75";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** The app's always-dark theme (see app.css): charcoal surfaces, saffron accent. */
const OG_COLORS = {
  background: "#18191c",
  card: "#222327",
  border: "#34353a",
  foreground: "#f4f4f5",
  muted: "#a1a1aa",
  saffron: "#f2b544",
} as const;

function pantriMarkDataUri(fill: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 283 309"><path fill="${fill}" fill-rule="evenodd" d="${PANTRI_MARK_PATH}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Caps title length for the OG card, which then clamps to its lines with an ellipsis;
 * scrapers still get the full name from og:title.
 */
export function truncateOgTitle(name: string, maxChars = 90): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

/** Caps blurb length for the OG image card (meta uses a longer limit). */
export function truncateOgDescription(description: string, maxChars = 140): string {
  const trimmed = description.trim().replace(/\s+/g, " ");
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

export function buildShareOgHtml(input: {
  host: string;
  recipeName: string;
  description?: string | null;
  /** The dish photo, as a data URI. Without one the card shows the Pantri mark instead. */
  photoSrc?: string | null;
}): string {
  const host = escapeHtml(input.host.toLowerCase());
  const title = escapeHtml(capitalizeFirst(truncateOgTitle(input.recipeName)));
  const description = input.description?.trim()
    ? escapeHtml(truncateOgDescription(input.description))
    : null;
  const markSrc = pantriMarkDataUri(OG_COLORS.background);
  const c = OG_COLORS;
  // Clamped with an ellipsis rather than cut off mid-line.
  const clamp = (lines: number) =>
    `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ${lines}; text-overflow: ellipsis; overflow: hidden;`;

  const hostPill = `<div style="display: flex; align-items: center; background: ${c.card}; border: 2px solid ${c.border}; border-radius: 999px; padding: 8px 22px; font-size: 22px; font-weight: 600; color: ${c.muted};">
        ${host}
      </div>`;
  const titleBlock = (
    size: number,
    lines: number,
  ) => `<div style="${clamp(lines)} width: 100%; font-size: ${size}px; font-weight: 800; color: ${c.foreground}; line-height: 1.12; letter-spacing: -0.02em;">
        ${title}
      </div>`;
  const descriptionBlock = description
    ? `<div style="${clamp(2)} width: 100%; font-size: 28px; font-weight: 600; color: ${c.muted}; line-height: 1.4;">
        ${description}
      </div>`
    : "";
  const cta = `<div style="display: flex; align-items: center; background: ${c.saffron}; color: ${c.background}; border-radius: 20px; padding: 18px 36px; font-size: 28px; font-weight: 600;">
        See recipe
      </div>`;

  if (input.photoSrc) {
    // Photo down the left; the mark shrinks to a small tile beside the host.
    const photoSrc = escapeHtml(input.photoSrc);
    return `
<div style="display: flex; width: 1200px; height: 630px; background: ${c.background}; font-family: Poppins, sans-serif;">
  <img src="${photoSrc}" width="540" height="630" style="display: flex; width: 540px; height: 630px; object-fit: cover; flex-shrink: 0;" />
  <div style="display: flex; flex-direction: column; width: 660px; height: 630px; align-items: flex-start; justify-content: center; gap: 24px; padding: 56px 60px;">
    <div style="display: flex; align-items: center; gap: 14px;">
      <div style="display: flex; width: 52px; height: 52px; align-items: center; justify-content: center; background: ${c.saffron}; border-radius: 14px;">
        <img src="${markSrc}" width="30" height="33" style="display: flex; width: 30px; height: 33px;" />
      </div>
      ${hostPill}
    </div>
    ${titleBlock(description ? 50 : 60, description ? 3 : 4)}
    ${descriptionBlock}
    ${cta}
  </div>
</div>
`.trim();
  }

  return `
<div style="display: flex; width: 100%; height: 100%; background: ${c.background}; align-items: center; padding: 56px 72px; font-family: Poppins, sans-serif;">
  <div style="display: flex; width: 100%; align-items: center; gap: 64px;">
    <div style="display: flex; width: 340px; height: 340px; align-items: center; justify-content: center; flex-shrink: 0; transform: rotate(-6deg);">
      <div style="display: flex; width: 300px; height: 300px; align-items: center; justify-content: center; background: ${c.saffron}; border-radius: 64px; box-shadow: 0 28px 64px rgba(0,0,0,0.5);">
        <img src="${markSrc}" width="176" height="192" style="display: flex; width: 176px; height: 192px;" />
      </div>
    </div>
    <div style="display: flex; flex-direction: column; flex: 1; align-items: flex-start; justify-content: center; gap: 24px; min-width: 0;">
      ${hostPill}
      ${titleBlock(description ? 56 : 68, description ? 2 : 3)}
      ${descriptionBlock}
      ${cta}
    </div>
  </div>
</div>
`.trim();
}
