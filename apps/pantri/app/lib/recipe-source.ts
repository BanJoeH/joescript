/** "Ottolenghi Simple · p. 97", "Ottolenghi Simple" or "p. 97"; null when neither is set. */
export function formatRecipeSource(book?: string | null, page?: string | null): string | null {
  const title = book?.trim();
  const pageText = page?.trim();
  const pageLabel = pageText ? `${/[-–,]/.test(pageText) ? "pp." : "p."} ${pageText}` : "";
  if (title && pageLabel) return `${title} · ${pageLabel}`;
  return title || pageLabel || null;
}

export type NameSourceSuggestion = {
  /** The name without the cookbook part. */
  name: string;
  book: string;
  page: string;
};

const PAGE = String.raw`(\d{1,4}(?:\s*[-–]\s*\d{1,4})?)`;
const PAGE_WORD = String.raw`(?:pp?|pgs?|pages?)\.?`;
/** "Dishoom, p. 97", "Dishoom pg97", "Dishoom page 97", "p97". */
const BOOK_THEN_PAGE_WORD = new RegExp(String.raw`^(.*?)[\s,;:–-]*\b${PAGE_WORD}\s*${PAGE}$`, "i");
/** "Dishoom 97", "Dishoom, 96-97". */
const BOOK_THEN_NUMBER = new RegExp(String.raw`^(.*?[^\d\s,])[\s,]+${PAGE}$`);
/** A name ending in a parenthetical or bracketed note. */
const TRAILING_NOTE = /^(.*?\S)\s*[([]\s*([^()[\]]+?)\s*[)\]]\s*$/;
/** A name ending in " - Dishoom p97" (a page is required, so plain dashes in names aren't split). */
const TRAILING_DASH = new RegExp(
  String.raw`^(.*?\S)\s+[–—|-]\s+(.+?\b${PAGE_WORD}\s*${PAGE})\s*$`,
  "i",
);

function tidyPage(page: string): string {
  return page.replace(/\s*[-–]\s*/, "-");
}

function splitBookAndPage(note: string): { book: string; page: string } {
  const withWord = note.match(BOOK_THEN_PAGE_WORD);
  if (withWord) return { book: withWord[1].trim(), page: tidyPage(withWord[2]) };
  const withNumber = note.match(BOOK_THEN_NUMBER);
  if (withNumber) return { book: withNumber[1].trim(), page: tidyPage(withNumber[2]) };
  return { book: note.trim(), page: "" };
}

/**
 * A guess at the cookbook and page tucked into a recipe's name, as in
 * "Chicken curry (Dishoom p. 97)". Only a guess: the tidy page asks before using it.
 */
export function suggestSourceFromName(name: string): NameSourceSuggestion | null {
  const trimmed = name.trim();
  const note = trimmed.match(TRAILING_NOTE) ?? trimmed.match(TRAILING_DASH);
  if (!note) return null;
  const rest = note[1].trim();
  const { book, page } = splitBookAndPage(note[2]);
  if (!rest || (!book && !page)) return null;
  return { name: rest, book, page };
}

/** A recipe whose name looks like it holds a cookbook source, and no source is set yet. */
export function needsSourceTidy(recipe: {
  name: string;
  book?: string | null;
  page?: string | null;
}): NameSourceSuggestion | null {
  if (recipe.book || recipe.page) return null;
  return suggestSourceFromName(recipe.name);
}
