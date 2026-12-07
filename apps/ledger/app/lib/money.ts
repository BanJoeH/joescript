const whole = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 0,
});
const exact = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const compact = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** £1,234 */
export function formatPounds(pence: number) {
  return whole.format(Math.round(pence / 100));
}

/** £1,234.56 */
export function formatPence(pence: number) {
  return exact.format(pence / 100);
}

/** £12K — for axis ticks. */
export function formatPoundsCompact(pence: number) {
  const pounds = pence / 100;
  return Math.abs(pounds) < 10_000 ? whole.format(Math.round(pounds)) : compact.format(pounds);
}

export function formatPct(pct: number) {
  const rounded = Math.round(Math.abs(pct));
  return `${pct < 0 ? "−" : pct > 0 ? "+" : ""}${rounded}%`;
}

/** +£120 / −£120 */
export function formatSignedPounds(pence: number) {
  const value = whole.format(Math.abs(Math.round(pence / 100)));
  return pence > 0 ? `+${value}` : pence < 0 ? `−${value}` : value;
}
