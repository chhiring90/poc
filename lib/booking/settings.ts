import {
  WEEKDAYS,
  isValidTimeZone,
  parseClock,
  toDateOnly,
  type Weekday,
} from "@/lib/booking/time";

/** Availability window in minutes after local midnight, e.g. 540–1020. */
export type TimeWindow = { start: number; end: number };

export type DateOverride = {
  from: string;
  to: string;
  type: "available" | "unavailable";
  window: TimeWindow | null;
};

export type BookingSettings = {
  enabled: boolean;
  hostName: string;
  timeZone: string;
  slotMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  maxUpcomingPerEmail: number;
  useWeeklyHours: boolean;
  weeklyHours: Record<Weekday, TimeWindow[]>;
  overrides: DateOverride[];
  notifyEmails: string[];
  meetingProvider: "zoho" | "jitsi";
};

export const DEFAULT_TIME_ZONE = "Europe/London";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOr(value: unknown, fallback: number, min: number, max: number) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function window(start: unknown, end: unknown): TimeWindow | null {
  const s = parseClock(start);
  const e = parseClock(end);
  if (s === null || e === null || e <= s) return null;
  return { start: s, end: e };
}

/** Turns the raw `booking-settings` global into safe, typed settings. */
export function normalizeBookingSettings(raw: unknown): BookingSettings {
  const doc = isRecord(raw) ? raw : {};
  const timeZone = isValidTimeZone(doc.timezone)
    ? doc.timezone
    : DEFAULT_TIME_ZONE;

  const weeklyHours = Object.fromEntries(
    WEEKDAYS.map((day) => [day, [] as TimeWindow[]]),
  ) as Record<Weekday, TimeWindow[]>;
  for (const row of Array.isArray(doc.weeklyHours) ? doc.weeklyHours : []) {
    if (!isRecord(row)) continue;
    const day = row.day as Weekday;
    const w = window(row.start, row.end);
    if (WEEKDAYS.includes(day) && w) weeklyHours[day].push(w);
  }

  const overrides: DateOverride[] = [];
  for (const row of Array.isArray(doc.dateOverrides) ? doc.dateOverrides : []) {
    if (!isRecord(row)) continue;
    const from = toDateOnly(row.from, timeZone);
    const to = toDateOnly(row.to, timeZone) ?? from;
    if (!from || !to) continue;
    const type = row.type === "available" ? "available" : "unavailable";
    const w = type === "available" ? window(row.start, row.end) : null;
    if (type === "available" && !w) continue;
    overrides.push({
      from: from <= to ? from : to,
      to: from <= to ? to : from,
      type,
      window: w,
    });
  }

  const notifyEmails = (Array.isArray(doc.notifyEmails) ? doc.notifyEmails : [])
    .map((row) => (isRecord(row) && typeof row.email === "string" ? row.email.trim() : ""))
    .filter(Boolean);

  return {
    enabled: doc.enabled !== false,
    hostName:
      typeof doc.hostName === "string" && doc.hostName.trim()
        ? doc.hostName.trim()
        : "POC Tech",
    timeZone,
    slotMinutes: numberOr(doc.slotMinutes, 30, 10, 240),
    bufferMinutes: numberOr(doc.bufferMinutes, 0, 0, 120),
    minNoticeHours: numberOr(doc.minNoticeHours, 12, 0, 24 * 14),
    maxDaysAhead: numberOr(doc.maxDaysAhead, 60, 1, 365),
    maxUpcomingPerEmail: numberOr(doc.maxUpcomingPerEmail, 2, 1, 20),
    useWeeklyHours: doc.useWeeklyHours !== false,
    weeklyHours,
    overrides,
    notifyEmails,
    meetingProvider: doc.meetingProvider === "jitsi" ? "jitsi" : "zoho",
  };
}
