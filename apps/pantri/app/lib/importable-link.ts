/**
 * True when text typed into a recipe's Link field looks like a web page we could
 * read the recipe from, so the form can offer "Import from link".
 */
export function isImportableLink(text: string): boolean {
  const trimmed = text.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return false;
  try {
    return new URL(trimmed).hostname.includes(".");
  } catch {
    return false;
  }
}
