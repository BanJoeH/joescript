/** Generous cap so share/cook blobs stay bounded without feeling form-limited. */
export const RECIPE_DESCRIPTION_MAX_LENGTH = 2000;

/** Cookbook titles are short; this just keeps junk out. */
export const RECIPE_BOOK_MAX_LENGTH = 200;

/** Page numbers or ranges ("97", "96-97"). */
export const RECIPE_PAGE_MAX_LENGTH = 20;
