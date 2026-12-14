import type { BookingSettings, TimeWindow } from "@/lib/booking/settings";
import {
  MINUTE,
  addDays,
  dateInZone,
  weekdayOf,
  zonedToUtc,
} from "@/lib/booking/time";

export type BusyRange = { start: number; end: number };

/**
 * Opening hours for one calendar date (in the host's time zone).
 *
 * 1. An "unavailable" period covering the date closes the whole day.
 * 2. "Available" periods covering the date replace the weekly hours.
 * 3. Otherwise the weekly hours for that weekday apply (if turned on).
 */
export function windowsForDate(
  date: string,
  settings: BookingSettings,
): TimeWindow[] {
  const covering = settings.overrides.filter(
    (o) => o.from <= date && date <= o.to,
  );
  if (covering.some((o) => o.type === "unavailable")) return [];
  const special = covering.flatMap((o) => (o.window ? [o.window] : []));
  if (special.length > 0) return special;
  return settings.useWeeklyHours ? settings.weeklyHours[weekdayOf(date)] : [];
}

/**
 * Every bookable slot start (UTC ms) from `now` up to `maxDaysAhead`,
 * skipping slots inside the notice period or clashing with `busy` ranges.
 */
export function computeSlots(
  settings: BookingSettings,
  busy: BusyRange[],
  now: number = Date.now(),
): number[] {
  const { timeZone, slotMinutes, bufferMinutes } = settings;
  const slotMs = slotMinutes * MINUTE;
  const bufferMs = bufferMinutes * MINUTE;
  const earliest = now + settings.minNoticeHours * 60 * MINUTE;
  const today = dateInZone(now, timeZone);
  const seen = new Set<number>();
  const slots: number[] = [];

  for (let offset = 0; offset <= settings.maxDaysAhead; offset += 1) {
    const date = addDays(today, offset);
    for (const w of windowsForDate(date, settings)) {
      for (
        let minute = w.start;
        minute + slotMinutes <= w.end;
        minute += slotMinutes + bufferMinutes
      ) {
        const start = zonedToUtc(date, minute, timeZone);
        const end = start + slotMs;
        if (start < earliest || seen.has(start)) continue;
        const clashes = busy.some(
          (b) => start < b.end + bufferMs && b.start - bufferMs < end,
        );
        if (clashes) continue;
        seen.add(start);
        slots.push(start);
      }
    }
  }

  return slots.sort((a, b) => a - b);
}
