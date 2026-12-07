/** Calendar month keys (`YYYY-MM`) and UK dates (`YYYY-MM-DD`) as plain strings. */

export type MonthKey = string;

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (mon - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

/** Inclusive list of months from `from` to `to`. Empty when `from` is after `to`. */
export function monthsBetween(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  for (let month = from; month <= to; month = addMonths(month, 1)) out.push(month);
  return out;
}

export function monthCount(from: MonthKey, to: MonthKey) {
  return monthsBetween(from, to).length;
}

export function daysInMonth(month: MonthKey) {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, mon, 0)).getUTCDate();
}

export function monthOf(date: string): MonthKey {
  return date.slice(0, 7);
}

export function dayOf(date: string) {
  return Number(date.slice(8, 10));
}

const LABEL = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});
const LONG_LABEL = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function toDate(month: MonthKey) {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, mon - 1, 1));
}

/** "Mar 26" */
export function monthLabel(month: MonthKey) {
  return LABEL.format(toDate(month));
}

/** "March 2026" */
export function monthLongLabel(month: MonthKey) {
  return LONG_LABEL.format(toDate(month));
}
