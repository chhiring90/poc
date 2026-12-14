"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight, Video } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchBookingSlots } from "@/app/(frontend)/contact/actions";

// The "book a call" branch of /contact: loading free slots, the month
// calendar + time buttons, and the "You're booked" screen.

export type SlotsState =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      enabled: boolean;
      slotMinutes: number;
      slots: string[];
    };

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const subscribeNever = () => () => {};

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** The visitor's own time zone; "UTC" while rendering on the server. */
export function useVisitorTimeZone(): string {
  return useSyncExternalStore(subscribeNever, browserTimeZone, () => "UTC");
}

/** "YYYY-MM-DD" of an ISO instant in the visitor's time zone. */
function localDateKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatLongDate(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

function dateFromKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function monthKey(key: string) {
  return key.slice(0, 7);
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1 + delta, 1));
  return next.toISOString().slice(0, 7);
}

/** 6×7 grid of "YYYY-MM-DD" (or null padding) for a month, Monday first. */
function monthGrid(month: string): Array<string | null> {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export type BookingSlots = {
  state: SlotsState;
  timeZone: string;
  slotMinutes: number;
  reload: () => Promise<void>;
};

/**
 * Free slots from the server. Loads the first time `active` is true, so a
 * page can mount this early and only fetch once the visitor needs times.
 */
export function useBookingSlots(active = true): BookingSlots {
  const timeZone = useVisitorTimeZone();
  const [state, setState] = useState<SlotsState>({ status: "loading" });
  const started = useRef(false);

  const request = useCallback(async (): Promise<SlotsState> => {
    try {
      const result = await fetchBookingSlots();
      return {
        status: "ready",
        enabled: result.enabled,
        slotMinutes: result.slotMinutes,
        slots: result.slots,
      };
    } catch {
      return { status: "error" };
    }
  }, []);

  const reload = useCallback(async () => {
    started.current = true;
    setState({ status: "loading" });
    setState(await request());
  }, [request]);

  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    void request().then(setState);
  }, [active, request]);

  return {
    state,
    timeZone,
    slotMinutes: state.status === "ready" ? state.slotMinutes : 30,
    reload,
  };
}

/** True once slots have loaded and at least one time can be booked. */
export function hasBookableSlots(state: SlotsState): boolean {
  return state.status === "ready" && state.enabled && state.slots.length > 0;
}

type SlotPickerProps = {
  slots: BookingSlots;
  selectedSlot: string | null;
  onSelectSlot: (slot: string) => void;
  error?: string | null;
  /** Shown when booking is paused or every time is taken. */
  emptyState: ReactNode;
};

/** Month calendar of days with free times, then the times for the chosen day. */
export function SlotPicker({ slots, selectedSlot, onSelectSlot, error, emptyState }: SlotPickerProps) {
  const { state, timeZone, reload } = slots;

  const slotsByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    if (state.status !== "ready") return map;
    for (const slot of state.slots) {
      const key = localDateKey(slot, timeZone);
      map.set(key, [...(map.get(key) ?? []), slot]);
    }
    return map;
  }, [state, timeZone]);

  // Reopen on the day of an already-picked slot (e.g. after "Change time").
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    selectedSlot ? localDateKey(selectedSlot, timeZone) : null,
  );
  const [month, setMonth] = useState<string | null>(() =>
    selectedSlot ? monthKey(localDateKey(selectedSlot, timeZone)) : null,
  );

  const availableDates = useMemo(() => [...slotsByDate.keys()].sort(), [slotsByDate]);
  const firstMonth = availableDates[0] ? monthKey(availableDates[0]) : null;
  const lastMonth = availableDates.at(-1) ? monthKey(availableDates.at(-1)!) : null;
  const visibleMonth = month ?? firstMonth;
  // Forget the picked date if it has no slots left after a reload.
  const activeDate = selectedDate && slotsByDate.has(selectedDate) ? selectedDate : null;

  if (state.status === "loading") {
    return (
      <div className="grid gap-3" aria-busy="true" aria-label="Loading available times">
        <div className="h-8 w-40 animate-pulse bg-muted" />
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="aspect-square animate-pulse bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="text-center">
        <p className="mb-6 text-muted-foreground">We couldn&apos;t load available times.</p>
        <Button variant="outline" onClick={() => void reload()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!hasBookableSlots(state) || !visibleMonth) {
    return <>{emptyState}</>;
  }

  const canGoBack = Boolean(firstMonth && visibleMonth > firstMonth);
  const canGoForward = Boolean(lastMonth && visibleMonth < lastMonth);
  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateFromKey(`${visibleMonth}-01`));
  const daySlots = activeDate ? slotsByDate.get(activeDate) ?? [] : [];

  return (
    <div>
      {error && (
        <p role="alert" className="mb-6 border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-display text-2xl font-bold tracking-tight">{monthLabel}</h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setMonth(shiftMonth(visibleMonth, -1))}
            disabled={!canGoBack}
            aria-label="Previous month"
          >
            <ChevronLeft size={18} />
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setMonth(shiftMonth(visibleMonth, 1))}
            disabled={!canGoForward}
            aria-label="Next month"
          >
            <ChevronRight size={18} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center" role="grid" aria-label={monthLabel}>
        {WEEKDAY_HEADERS.map((day) => (
          <div key={day} className="pb-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            {day}
          </div>
        ))}
        {monthGrid(visibleMonth).map((date, index) => {
          if (!date) return <div key={`pad-${index}`} />;
          const available = slotsByDate.has(date);
          const selected = date === activeDate;
          return (
            <button
              key={date}
              type="button"
              disabled={!available}
              onClick={() => setSelectedDate(date)}
              aria-pressed={selected}
              aria-label={`${date}${available ? ", times available" : ", no times"}`}
              className={cn(
                "aspect-square border text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                available
                  ? "border-primary/30 bg-primary/5 font-semibold text-foreground hover:border-primary hover:bg-primary/10"
                  : "cursor-default border-transparent text-muted-foreground/40",
                selected && "border-primary bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>

      <p className="mt-4 font-mono text-[11px] text-muted-foreground">Times shown in {timeZone}</p>

      {activeDate && (
        <div className="mt-8 border-t border-border pt-8">
          <h3 className="mb-4 font-semibold">
            {formatLongDate(daySlots[0] ?? `${activeDate}T12:00:00Z`, timeZone)}
          </h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {daySlots.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => onSelectSlot(slot)}
                className={cn(
                  "h-11 border border-border font-mono text-sm transition-colors hover:border-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  slot === selectedSlot && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {formatTime(slot, timeZone)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The highlighted "Tuesday 16 December · 10:00 – 10:30" box above the form. */
export function SelectedSlotCard({
  slot,
  slotMinutes,
  timeZone,
}: {
  slot: string;
  slotMinutes: number;
  timeZone: string;
}) {
  return (
    <div className="mb-8 border border-primary/30 bg-primary/5 p-5">
      <p className="font-display text-xl font-bold">{formatLongDate(slot, timeZone)}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {formatTime(slot, timeZone)} –{" "}
        {formatTime(new Date(Date.parse(slot) + slotMinutes * 60_000).toISOString(), timeZone)} ·{" "}
        {timeZone}
      </p>
    </div>
  );
}

export type ConfirmedBooking = { startsAt: string; meetingUrl: string; email: string };

/** Full-page "You're booked" screen shown after a successful booking. */
export function BookingConfirmed({
  booking,
  slotMinutes,
  timeZone,
}: {
  booking: ConfirmedBooking;
  slotMinutes: number;
  timeZone: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  return (
    <div className="flex min-h-[80vh] items-center justify-center px-5 py-32">
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xl border border-border bg-card p-10 text-center shadow-2xl shadow-black/5 md:p-16"
      >
        <div className="mx-auto mb-10 flex h-16 w-16 items-center justify-center bg-primary text-2xl text-primary-foreground">
          ✓
        </div>
        <p className="mb-5 font-mono text-xs uppercase tracking-[0.2em] text-primary">You&apos;re booked</p>
        <h1 className="mb-6 font-display text-4xl font-bold tracking-tight md:text-5xl">
          See you {formatLongDate(booking.startsAt, timeZone)}
        </h1>
        <p className="mb-8 text-lg leading-relaxed text-muted-foreground">
          {formatTime(booking.startsAt, timeZone)} ({timeZone}) · {slotMinutes} minutes. We sent the
          invite and video link to <strong>{booking.email}</strong>. Check your spam folder if it
          hasn&apos;t arrived in a few minutes.
        </p>
        <a
          href={booking.meetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 font-mono text-sm text-primary underline-offset-4 hover:underline"
        >
          <Video size={16} aria-hidden="true" /> Video call link
        </a>
      </motion.div>
    </div>
  );
}
