/** Colour token per account; the first two match the validated chart palette in app.css. */
export function accountColor(accountId: string) {
  if (accountId === "personal") return "var(--series-personal)";
  if (accountId === "joint") return "var(--series-joint)";
  return "var(--series-commitment)";
}
