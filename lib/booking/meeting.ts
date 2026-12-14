import { randomBytes } from "node:crypto";
import { zonedParts } from "@/lib/booking/time";

/**
 * Video-call links for bookings.
 *
 * Zoho Meeting is used when its API credentials are set (see .env.example).
 * If they are missing, or Zoho refuses the request, a free Jitsi Meet room
 * is used instead so a booking never fails because of the meeting link.
 */

export type MeetingLink = {
  provider: "zoho" | "jitsi";
  joinUrl: string;
  hostUrl: string | null;
  meetingId: string | null;
  /** Why Zoho was not used, if it was skipped or failed. */
  note: string | null;
};

type CreateMeetingInput = {
  topic: string;
  agenda: string;
  startsAt: number;
  durationMinutes: number;
  timeZone: string;
  participantEmail: string;
  preferred: "zoho" | "jitsi";
};

function zohoConfig() {
  const {
    ZOHO_CLIENT_ID,
    ZOHO_CLIENT_SECRET,
    ZOHO_REFRESH_TOKEN,
    ZOHO_MEETING_ZSOID,
    ZOHO_MEETING_PRESENTER_ID,
  } = process.env;
  if (
    !ZOHO_CLIENT_ID ||
    !ZOHO_CLIENT_SECRET ||
    !ZOHO_REFRESH_TOKEN ||
    !ZOHO_MEETING_ZSOID ||
    !ZOHO_MEETING_PRESENTER_ID
  ) {
    return null;
  }
  // Data centre of the Zoho account: com, eu, in, com.au, jp, ca, sa …
  const dc = (process.env.ZOHO_DC || "com").replace(/^\.+/, "");
  return {
    clientId: ZOHO_CLIENT_ID,
    clientSecret: ZOHO_CLIENT_SECRET,
    refreshToken: ZOHO_REFRESH_TOKEN,
    zsoid: ZOHO_MEETING_ZSOID,
    presenter: ZOHO_MEETING_PRESENTER_ID,
    accountsUrl: `https://accounts.zoho.${dc}`,
    meetingUrl: `https://meeting.zoho.${dc}`,
  };
}

export function isZohoMeetingConfigured(): boolean {
  return zohoConfig() !== null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function zohoAccessToken(
  config: NonNullable<ReturnType<typeof zohoConfig>>,
): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const params = new URLSearchParams({
    refresh_token: config.refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
  });
  const response = await fetch(`${config.accountsUrl}/oauth/v2/token?${params}`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!response.ok || !body.access_token) {
    throw new Error(`Zoho token refresh failed: ${body.error ?? response.status}`);
  }
  // expires_in is in seconds (normally 3600).
  const seconds = body.expires_in && body.expires_in < 100_000 ? body.expires_in : 3600;
  cachedToken = { value: body.access_token, expiresAt: Date.now() + seconds * 1000 };
  return body.access_token;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Zoho Meeting wants e.g. "Dec 19, 2026 07:00 PM" in the given zone. */
function zohoStartTime(timestamp: number, timeZone: string): string {
  const p = zonedParts(timestamp, timeZone);
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${MONTHS[p.month - 1]} ${pad(p.day)}, ${p.year} ${pad(hour12)}:${pad(p.minute)} ${p.hour < 12 ? "AM" : "PM"}`;
}

async function createZohoMeeting(
  input: CreateMeetingInput,
  config: NonNullable<ReturnType<typeof zohoConfig>>,
): Promise<MeetingLink> {
  const token = await zohoAccessToken(config);
  const response = await fetch(
    `${config.meetingUrl}/api/v2/${config.zsoid}/sessions.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        "Content-Type": "application/json;charset=UTF-8",
      },
      body: JSON.stringify({
        session: {
          topic: input.topic,
          agenda: input.agenda,
          presenter: Number(config.presenter),
          startTime: zohoStartTime(input.startsAt, input.timeZone),
          duration: input.durationMinutes * 60_000,
          timezone: input.timeZone,
          participants: [{ email: input.participantEmail }],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = (await response.json().catch(() => ({}))) as {
    session?: { joinLink?: string; startLink?: string; meetingKey?: string | number };
    error?: { message?: string } | string;
  };
  const session = body.session;
  if (!response.ok || !session?.joinLink) {
    const reason =
      typeof body.error === "string" ? body.error : body.error?.message ?? `HTTP ${response.status}`;
    throw new Error(`Zoho Meeting create failed: ${reason}`);
  }
  return {
    provider: "zoho",
    joinUrl: session.joinLink,
    hostUrl: session.startLink ?? null,
    meetingId: session.meetingKey != null ? String(session.meetingKey) : null,
    note: null,
  };
}

function createJitsiMeeting(note: string | null): MeetingLink {
  const room = `POC-Discovery-${randomBytes(6).toString("hex")}`;
  return {
    provider: "jitsi",
    joinUrl: `https://meet.jit.si/${room}`,
    hostUrl: null,
    meetingId: room,
    note,
  };
}

export async function createMeetingLink(
  input: CreateMeetingInput,
): Promise<MeetingLink> {
  if (input.preferred === "jitsi") return createJitsiMeeting(null);
  const config = zohoConfig();
  if (!config) {
    return createJitsiMeeting("Zoho Meeting is not configured (ZOHO_* env vars missing).");
  }
  try {
    return await createZohoMeeting(input, config);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[booking] Zoho Meeting failed, using Jitsi instead:", message);
    return createJitsiMeeting(message);
  }
}

/** Best effort: removes a Zoho meeting when a booking is cancelled. */
export async function deleteZohoMeeting(meetingKey: string): Promise<void> {
  const config = zohoConfig();
  if (!config) return;
  try {
    const token = await zohoAccessToken(config);
    await fetch(
      `${config.meetingUrl}/api/v2/${config.zsoid}/sessions/${encodeURIComponent(meetingKey)}.json`,
      {
        method: "DELETE",
        headers: { Authorization: `Zoho-oauthtoken ${token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch (error) {
    console.error("[booking] Could not delete Zoho meeting", meetingKey, error);
  }
}
