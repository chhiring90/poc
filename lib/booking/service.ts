import config from "@payload-config";
import { getPayload, type Payload } from "payload";
import { z } from "zod";
import { sendBookingConfirmation } from "@/lib/booking/emails";
import { createMeetingLink } from "@/lib/booking/meeting";
import {
  normalizeBookingSettings,
  type BookingSettings,
} from "@/lib/booking/settings";
import { computeSlots, type BusyRange } from "@/lib/booking/slots";
import { isValidTimeZone, MINUTE } from "@/lib/booking/time";
import {
  answersToText,
  describeAnswers,
  projectAnswersSchema,
} from "@/lib/contact/answers";

export type SlotsResult = {
  enabled: boolean;
  slotMinutes: number;
  hostTimeZone: string;
  slots: string[];
};

export type CreateBookingResult =
  | {
      ok: true;
      booking: {
        startsAt: string;
        endsAt: string;
        meetingUrl: string;
        email: string;
      };
    }
  | { ok: false; error: string; slotTaken?: boolean };

async function loadSettings(payload: Payload): Promise<BookingSettings> {
  const raw = await payload.findGlobal({ slug: "bookingSettings", depth: 0 });
  return normalizeBookingSettings(raw);
}

async function loadBusyRanges(
  payload: Payload,
  settings: BookingSettings,
  now: number,
): Promise<BusyRange[]> {
  const { docs } = await payload.find({
    collection: "bookings",
    depth: 0,
    pagination: false,
    limit: 2000,
    where: {
      and: [
        { status: { equals: "confirmed" } },
        {
          endsAt: {
            greater_than: new Date(now - settings.bufferMinutes * MINUTE).toISOString(),
          },
        },
      ],
    },
  });
  return docs.flatMap((doc) => {
    const start = Date.parse(String(doc.startsAt));
    const end = Date.parse(String(doc.endsAt));
    return Number.isNaN(start) || Number.isNaN(end) ? [] : [{ start, end }];
  });
}

export async function getAvailableSlots(): Promise<SlotsResult> {
  const payload = await getPayload({ config });
  const settings = await loadSettings(payload);
  if (!settings.enabled) {
    return {
      enabled: false,
      slotMinutes: settings.slotMinutes,
      hostTimeZone: settings.timeZone,
      slots: [],
    };
  }
  const now = Date.now();
  const busy = await loadBusyRanges(payload, settings, now);
  return {
    enabled: true,
    slotMinutes: settings.slotMinutes,
    hostTimeZone: settings.timeZone,
    slots: computeSlots(settings, busy, now).map((t) => new Date(t).toISOString()),
  };
}

export const bookingInputSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  company: z.string().trim().max(160).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  startsAt: z.string().datetime(),
  timeZone: z.string().max(64),
  /** Answers from the contact page questions, when booked from /contact. */
  answers: projectAnswersSchema,
  /** Honeypot: hidden from people, bots tend to fill it in. */
  website: z.string().max(0).optional().default(""),
});

export type BookingInput = z.input<typeof bookingInputSchema>;

function isUniqueViolation(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${JSON.stringify(error)}` : String(error);
  return /unique|duplicate|slot_key/i.test(text);
}

export async function createBooking(input: BookingInput): Promise<CreateBookingResult> {
  const parsed = bookingInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your details." };
  }
  const data = parsed.data;
  const payload = await getPayload({ config });
  const settings = await loadSettings(payload);
  if (!settings.enabled) {
    return { ok: false, error: "Online booking is paused right now. Please use the contact form." };
  }

  const now = Date.now();
  const startsAt = Date.parse(data.startsAt);
  const endsAt = startsAt + settings.slotMinutes * MINUTE;
  const visitorTimeZone = isValidTimeZone(data.timeZone) ? data.timeZone : settings.timeZone;

  const upcoming = await payload.count({
    collection: "bookings",
    where: {
      and: [
        { email: { equals: data.email } },
        { status: { equals: "confirmed" } },
        { startsAt: { greater_than: new Date(now).toISOString() } },
      ],
    },
  });
  if (upcoming.totalDocs >= settings.maxUpcomingPerEmail) {
    return {
      ok: false,
      error: "You already have a call booked with us. Reply to your confirmation email to change it.",
    };
  }

  const busy = await loadBusyRanges(payload, settings, now);
  if (!computeSlots(settings, busy, now).includes(startsAt)) {
    return { ok: false, slotTaken: true, error: "Sorry, that time was just taken. Please pick another." };
  }

  const answers = answersToText(await describeAnswers(data.answers)) || null;

  let booking: { id: string | number };
  try {
    booking = await payload.create({
      collection: "bookings",
      context: { skipBookingEmails: true },
      data: {
        name: data.name,
        email: data.email,
        company: data.company || undefined,
        notes: data.notes || undefined,
        answers: answers ?? undefined,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        status: "confirmed",
        visitorTimeZone,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, slotTaken: true, error: "Sorry, that time was just taken. Please pick another." };
    }
    payload.logger.error({ msg: "Booking create failed", err: error });
    return { ok: false, error: "Something went wrong saving your booking. Please try again." };
  }

  const meeting = await createMeetingLink({
    topic: `Discovery call: ${data.name}${data.company ? ` (${data.company})` : ""}`,
    agenda: data.notes || "Free discovery call",
    startsAt,
    durationMinutes: settings.slotMinutes,
    timeZone: settings.timeZone,
    participantEmail: data.email,
    preferred: settings.meetingProvider,
  });

  const emailErrors = await sendBookingConfirmation(payload, settings, {
    id: booking.id,
    name: data.name,
    email: data.email,
    company: data.company || null,
    notes: data.notes || null,
    answers,
    startsAt,
    endsAt,
    visitorTimeZone,
    meetingUrl: meeting.joinUrl,
    hostMeetingUrl: meeting.hostUrl,
  });

  const log = [meeting.note ? `meeting: ${meeting.note}` : "", ...emailErrors]
    .filter(Boolean)
    .join("\n");
  if (emailErrors.length > 0) {
    payload.logger.error({ msg: "Booking email failed", errors: emailErrors });
  }

  try {
    await payload.update({
      collection: "bookings",
      id: booking.id,
      context: { skipBookingEmails: true },
      data: {
        meetingProvider: meeting.provider,
        meetingUrl: meeting.joinUrl,
        hostMeetingUrl: meeting.hostUrl ?? undefined,
        meetingId: meeting.meetingId ?? undefined,
        deliveryLog: log || undefined,
      },
    });
  } catch (error) {
    payload.logger.error({ msg: "Booking update failed", err: error });
  }

  return {
    ok: true,
    booking: {
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      meetingUrl: meeting.joinUrl,
      email: data.email,
    },
  };
}
