/**
 * Small, dependency-free time-zone helpers for the booking system.
 *
 * Availability is entered in the admin's time zone (e.g. "Mon 09:00–17:00
 * Europe/London"), but slots are stored and sent to the browser as UTC
 * instants. These helpers convert between the two using Intl, so daylight
 * saving changes are handled by the platform's time-zone database.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function zonedParts(timestamp: number, timeZone: string): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(new Date(timestamp));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

/** Milliseconds the zone is ahead of UTC at the given instant. */
function zoneOffset(timestamp: number, timeZone: string): number {
  const p = zonedParts(timestamp, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(timestamp / 1000) * 1000;
}

/** "YYYY-MM-DD" + minutes after local midnight in `timeZone` → UTC ms. */
export function zonedToUtc(
  date: string,
  minutes: number,
  timeZone: string,
): number {
  const [year, month, day] = date.split("-").map(Number);
  const wallClock = Date.UTC(year, month - 1, day) + minutes * MINUTE;
  let guess = wallClock - zoneOffset(wallClock, timeZone);
  // A second pass settles instants close to a daylight-saving change.
  guess = wallClock - zoneOffset(guess, timeZone);
  return guess;
}

/** Calendar date ("YYYY-MM-DD") of an instant in `timeZone`. */
export function dateInZone(timestamp: number, timeZone: string): string {
  const p = zonedParts(timestamp, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day) + days * DAY);
  return next.toISOString().slice(0, 10);
}

export function weekdayOf(date: string): Weekday {
  const [year, month, day] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/** "09:30" → 570. Returns null for anything that is not a valid HH:MM. */
export function parseClock(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^([01]?\d|2[0-4]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes <= 24 * 60 ? minutes : null;
}

export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== "string" || !timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** A Payload `date` value (ISO string) → "YYYY-MM-DD" as the admin picked it. */
export function toDateOnly(value: unknown, timeZone: string): string | null {
  if (typeof value !== "string" || !value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return null;
  // Payload stores day-only dates as midday in the editor's zone, so reading
  // the date in the booking zone gives back the day that was picked.
  return dateInZone(timestamp, timeZone);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export { MINUTE, DAY };
