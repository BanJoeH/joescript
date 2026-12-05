/**
 * Capitalise the first letter of a name for display, leaving the rest as typed.
 * Stored names are inconsistent ("chili mac", "Chicken tikka"); this keeps lists
 * tidy without rewriting data or forcing title case ("(30 minute meals)" stays).
 * Text that starts with a number or symbol ("4 cloves garlic") is unchanged.
 */
export function capitalizeFirst(text: string): string {
  const first = text.charAt(0);
  const upper = first.toLocaleUpperCase();
  return upper === first ? text : upper + text.slice(1);
}
