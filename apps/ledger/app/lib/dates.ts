/**
 * Monzo dates are UK local time, and the household lives in the UK, so Ledger
 * buckets and displays everything in Europe/London regardless of the device.
 */
export const LEDGER_TIME_ZONE = "Europe/London";

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function getZonedParts(date: Date, timeZone = LEDGER_TIME_ZONE): ZonedParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string) {
  const parts = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

/** Build a UTC instant for a wall-clock datetime in `timeZone`. */
export function zonedLocalDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone = LEDGER_TIME_ZONE,
) {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset1 = getTimeZoneOffsetMs(new Date(wall), timeZone);
  const offset2 = getTimeZoneOffsetMs(new Date(wall - offset1), timeZone);
  return new Date(wall - offset2);
}

export function formatDate(date: Date, timeZone = LEDGER_TIME_ZONE) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(date);
}

export function formatDateTime(date: Date, timeZone = LEDGER_TIME_ZONE) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** A calendar date `YYYY-MM-DD` (already UK local), e.g. "5 Dec 2026". */
export function formatCalendarDate(date: string) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return formatDate(new Date(Date.UTC(year, month - 1, day, 12)), "UTC");
}

/** The sync runs daily; past this, a run has been missed. */
export const SYNC_STALE_MS = 26 * 60 * 60 * 1000;

function ukDayNumber(date: Date) {
  const { year, month, day } = getZonedParts(date);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** "Synced today, 09:43", "Synced yesterday, 04:17" or "Synced 3 Dec", and whether it is overdue. */
export function describeSync(last: Date | null, now: Date) {
  if (!last) return { label: "Not synced yet", stale: true };
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: LEDGER_TIME_ZONE,
  }).format(last);
  const daysAgo = ukDayNumber(now) - ukDayNumber(last);
  const when =
    daysAgo <= 0
      ? `today, ${time}`
      : daysAgo === 1
        ? `yesterday, ${time}`
        : new Intl.DateTimeFormat("en-GB", {
            day: "numeric",
            month: "short",
            timeZone: LEDGER_TIME_ZONE,
          }).format(last);
  return { label: `Synced ${when}`, stale: now.getTime() - last.getTime() > SYNC_STALE_MS };
}
