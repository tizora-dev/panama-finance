// Date and time helpers for a company's time zone (for example "Asia/Kolkata").
// Times are stored in the database as UTC; people type and read them in the company's zone.

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** How far the zone is ahead of UTC at a given moment, in milliseconds. */
function offsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** "2026-10-12T16:30" typed in the company's zone -> the matching moment (UTC). Null if invalid. */
export function localToUtc(local: string, timeZone: string): Date | null {
  const match = LOCAL_PATTERN.exec(local);
  if (!match) return null;
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(guess);
  // Reject dates such as 31 February that JavaScript would silently roll over.
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    h > 23 ||
    mi > 59
  ) {
    return null;
  }
  let utc = guess - offsetMs(guess, timeZone);
  const second = offsetMs(utc, timeZone);
  if (second !== guess - utc) utc = guess - second;
  return new Date(utc);
}

/** The current time in the zone, in the format a datetime-local input uses. */
export function nowLocalIn(timeZone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * A payment may be dated ahead (the customer pays before the instalment date and the receipt carries
 * that date), up to this many days.
 */
export const PAYMENT_DAYS_AHEAD = 31;

/** The latest day (YYYY-MM-DD) a payment may be dated, given today. */
export function latestPaymentDay(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + PAYMENT_DAYS_AHEAD)).toISOString().slice(0, 10);
}

/** A moment shown in the zone, for example "12 Oct 2026, 04:30 pm". */
export function formatDateTime(value: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}
