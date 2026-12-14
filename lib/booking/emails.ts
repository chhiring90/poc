import type { Payload } from "payload";
import { buildIcs } from "@/lib/booking/ics";
import type { BookingSettings } from "@/lib/booking/settings";

export type BookingEmailData = {
  id: string | number;
  name: string;
  email: string;
  company: string | null;
  notes: string | null;
  /** Answers from the contact page questions, one "Question: answer" per line. */
  answers?: string | null;
  startsAt: number;
  endsAt: number;
  visitorTimeZone: string;
  meetingUrl: string;
  hostMeetingUrl: string | null;
  sequence?: number;
};

function formatWhen(timestamp: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(timestamp));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function layout(title: string, rows: Array<[string, string]>, footer: string) {
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 16px 8px 0;color:#666;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td><td style="padding:8px 0;color:#111">${value}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e5e5e5;padding:32px">
<h1 style="margin:0 0 20px;font-size:22px;color:#111">${escapeHtml(title)}</h1>
<table style="border-collapse:collapse;font-size:15px;line-height:1.5">${body}</table>
<p style="margin:24px 0 0;font-size:13px;color:#666;line-height:1.6">${footer}</p>
</div></body></html>`;
}

export function link(url: string, label = url) {
  return `<a href="${escapeHtml(url)}" style="color:#2563eb">${escapeHtml(label)}</a>`;
}

export function fromAddress(payload: Payload): string {
  return payload.email?.defaultFromAddress || process.env.SMTP_FROM || process.env.SMTP_USER || "";
}

export function adminRecipients(payload: Payload, settings: BookingSettings): string[] {
  const list = settings.notifyEmails.length > 0 ? settings.notifyEmails : [fromAddress(payload)];
  return list.filter(Boolean);
}

function uidFor(booking: BookingEmailData, organizerEmail: string) {
  const domain = organizerEmail.split("@")[1] || "booking.local";
  return `booking-${booking.id}@${domain}`;
}

/** Sends the visitor their confirmation and the team a "new booking" note. */
export async function sendBookingConfirmation(
  payload: Payload,
  settings: BookingSettings,
  booking: BookingEmailData,
): Promise<string[]> {
  const errors: string[] = [];
  const organizer = { name: settings.hostName, email: fromAddress(payload) };
  const summary = `Discovery call · ${settings.hostName} × ${booking.name}`;
  const description = [
    `Free ${settings.slotMinutes}-minute discovery call with ${settings.hostName}.`,
    `Join the call: ${booking.meetingUrl}`,
    booking.notes ? `\nWhat you told us:\n${booking.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const base = {
    uid: uidFor(booking, organizer.email),
    sequence: booking.sequence ?? 0,
    start: booking.startsAt,
    end: booking.endsAt,
    summary,
    description,
    location: booking.meetingUrl,
    url: booking.meetingUrl,
    organizer,
  };

  try {
    await payload.sendEmail({
      to: { name: booking.name, address: booking.email },
      replyTo: adminRecipients(payload, settings)[0],
      subject: `Confirmed: your ${settings.slotMinutes}-minute discovery call with ${settings.hostName}`,
      text: [
        `Hi ${booking.name},`,
        "",
        `Your free discovery call with ${settings.hostName} is booked.`,
        `When: ${formatWhen(booking.startsAt, booking.visitorTimeZone)}`,
        `Join: ${booking.meetingUrl}`,
        "",
        "A calendar invite is attached. Reply to this email if you need to change the time.",
      ].join("\n"),
      html: layout(
        "Your discovery call is booked",
        [
          ["When", escapeHtml(formatWhen(booking.startsAt, booking.visitorTimeZone))],
          ["Length", `${settings.slotMinutes} minutes`],
          ["Join", link(booking.meetingUrl, "Open the video call")],
        ],
        `Hi ${escapeHtml(booking.name)}, thanks for booking. The calendar invite is attached, so you can add it to Gmail, Outlook, Apple or Zoho Calendar in one click. Need another time? Just reply to this email.`,
      ),
      icalEvent: {
        method: "REQUEST",
        filename: "discovery-call.ics",
        content: buildIcs({
          ...base,
          method: "REQUEST",
          attendee: { name: booking.name, email: booking.email },
        }),
      },
    });
  } catch (error) {
    errors.push(`visitor email: ${error instanceof Error ? error.message : String(error)}`);
  }

  const admins = adminRecipients(payload, settings);
  if (admins.length > 0) {
    try {
      await payload.sendEmail({
        to: admins,
        replyTo: { name: booking.name, address: booking.email },
        subject: `New discovery call: ${booking.name} · ${formatWhen(booking.startsAt, settings.timeZone)}`,
        text: [
          `${booking.name} <${booking.email}> booked a discovery call.`,
          `When: ${formatWhen(booking.startsAt, settings.timeZone)}`,
          booking.company ? `Company: ${booking.company}` : "",
          `Join: ${booking.meetingUrl}`,
          booking.hostMeetingUrl ? `Start as host: ${booking.hostMeetingUrl}` : "",
          booking.answers ? `\nProject:\n${booking.answers}` : "",
          booking.notes ? `\nNotes:\n${booking.notes}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        html: layout(
          "New discovery call booked",
          [
            ["Who", `${escapeHtml(booking.name)} &lt;${link(`mailto:${booking.email}`, booking.email)}&gt;`],
            ...(booking.company ? [["Company", escapeHtml(booking.company)] as [string, string]] : []),
            ["When", escapeHtml(formatWhen(booking.startsAt, settings.timeZone))],
            [
              "Their time",
              escapeHtml(formatWhen(booking.startsAt, booking.visitorTimeZone)),
            ],
            ["Join", link(booking.meetingUrl)],
            ...(booking.hostMeetingUrl
              ? [["Start as host", link(booking.hostMeetingUrl, "Start meeting")] as [string, string]]
              : []),
            ...(booking.answers
              ? [["Project", escapeHtml(booking.answers).replace(/\n/g, "<br>")] as [string, string]]
              : []),
            ...(booking.notes
              ? [["Notes", escapeHtml(booking.notes).replace(/\n/g, "<br>")] as [string, string]]
              : []),
          ],
          "Manage or cancel this booking in Payload admin → Bookings. Cancelling there emails the visitor automatically.",
        ),
        icalEvent: {
          method: "PUBLISH",
          filename: "discovery-call.ics",
          content: buildIcs({ ...base, method: "PUBLISH" }),
        },
      });
    } catch (error) {
      errors.push(`team email: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return errors;
}

/** Tells the visitor (and team) that a booking was cancelled. */
export async function sendBookingCancellation(
  payload: Payload,
  settings: BookingSettings,
  booking: BookingEmailData,
): Promise<string[]> {
  const errors: string[] = [];
  const ics = buildIcs({
    uid: uidFor(booking, fromAddress(payload)),
    sequence: (booking.sequence ?? 0) + 1,
    method: "CANCEL",
    start: booking.startsAt,
    end: booking.endsAt,
    summary: `Discovery call · ${settings.hostName} × ${booking.name}`,
    description: "This call has been cancelled.",
    location: booking.meetingUrl,
    organizer: { name: settings.hostName, email: fromAddress(payload) },
    attendee: { name: booking.name, email: booking.email },
  });
  try {
    await payload.sendEmail({
      to: { name: booking.name, address: booking.email },
      cc: adminRecipients(payload, settings),
      subject: `Cancelled: discovery call with ${settings.hostName}`,
      text: `Hi ${booking.name},\n\nYour discovery call on ${formatWhen(booking.startsAt, booking.visitorTimeZone)} has been cancelled. Reply to this email or book a new time on our website.`,
      html: layout(
        "Your discovery call was cancelled",
        [["Was booked for", escapeHtml(formatWhen(booking.startsAt, booking.visitorTimeZone))]],
        "Sorry for the change. Reply to this email or book a new time on our website.",
      ),
      icalEvent: { method: "CANCEL", filename: "discovery-call.ics", content: ics },
    });
  } catch (error) {
    errors.push(`cancellation email: ${error instanceof Error ? error.message : String(error)}`);
  }
  return errors;
}
