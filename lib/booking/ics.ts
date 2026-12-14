/**
 * Builds an iCalendar (.ics) invite. Gmail, Outlook/Hotmail, Apple Calendar
 * and Zoho Calendar all read this format, so the call lands in whatever
 * calendar the visitor uses, without them signing in anywhere.
 */

type Person = { name: string; email: string };

export type IcsInput = {
  uid: string;
  method: "REQUEST" | "PUBLISH" | "CANCEL";
  sequence?: number;
  start: number;
  end: number;
  summary: string;
  description: string;
  location: string;
  url?: string;
  organizer: Person;
  attendee?: Person;
};

function stamp(timestamp: number): string {
  return new Date(timestamp).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function escapeParam(value: string): string {
  return `"${value.replace(/"/g, "'")}"`;
}

/** Lines longer than 75 octets must be folded (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const chunks: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const charSize = Buffer.byteLength(char, "utf8");
    const limit = chunks.length === 0 ? 75 : 74;
    if (size + charSize > limit) {
      chunks.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += charSize;
  }
  chunks.push(current);
  return chunks.join("\r\n ");
}

export function buildIcs(input: IcsInput): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//POC Tech//Discovery Call//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${input.method}`,
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `SEQUENCE:${input.sequence ?? 0}`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(input.start)}`,
    `DTEND:${stamp(input.end)}`,
    `SUMMARY:${escapeText(input.summary)}`,
    `DESCRIPTION:${escapeText(input.description)}`,
    `LOCATION:${escapeText(input.location)}`,
    ...(input.url ? [`URL:${input.url}`] : []),
    `ORGANIZER;CN=${escapeParam(input.organizer.name)}:mailto:${input.organizer.email}`,
    ...(input.attendee
      ? [
          `ATTENDEE;CN=${escapeParam(input.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=${
            input.method === "CANCEL" ? "DECLINED" : "ACCEPTED"
          };RSVP=FALSE:mailto:${input.attendee.email}`,
        ]
      : []),
    `STATUS:${input.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    ...(input.method === "CANCEL"
      ? []
      : [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "DESCRIPTION:Discovery call in 15 minutes",
          "TRIGGER:-PT15M",
          "END:VALARM",
        ]),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
