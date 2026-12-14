# Discovery-call booking (/contact)

On `/contact`, visitors answer the project questions, then choose whether to
book a free discovery call. If they say yes, they pick a free slot, enter name + any email address
(Gmail, Outlook/Hotmail, Zoho, iCloud, work email…) and get:

- a confirmation email with a calendar invite (`.ics`) that opens in Google,
  Outlook, Apple and Zoho Calendar;
- a video-call link (Zoho Meeting, or a free Jitsi Meet room as fallback).

You get a "new booking" email with the same details and the host link.

## 1. Environment variables

Add to `.env` locally **and** to your hosting provider (e.g. Vercel):

```bash
# Zoho Mail SMTP. Custom-domain (organisation) mailboxes use smtppro;
# use .eu / .in / .com.au to match where your Zoho account lives.
SMTP_HOST=smtppro.zoho.eu
SMTP_PORT=465
SMTP_USER=hello@yourdomain.com
SMTP_PASS=            # Zoho → My Account → Security → App Passwords
SMTP_FROM=hello@yourdomain.com
SMTP_FROM_NAME=POC Tech

# Zoho Meeting (optional — without these, calls use free Jitsi links)
ZOHO_DC=eu            # com, eu, in, com.au, jp, ca …
ZOHO_CLIENT_ID=
ZOHO_CLIENT_SECRET=
ZOHO_REFRESH_TOKEN=
ZOHO_MEETING_ZSOID=
ZOHO_MEETING_PRESENTER_ID=
```

Without `SMTP_*`, Payload prints emails to the terminal instead of sending
them, which is fine for local testing.

To fill in the `ZOHO_*` values, follow the three steps at the top of
`scripts/zoho-meeting-setup.mjs`, then run:

```bash
node --env-file=.env scripts/zoho-meeting-setup.mjs <grant-code>
```

## 2. Database

`pnpm dev` adds the new tables to your dev database automatically. For
production, run the migration once:

```bash
pnpm payload migrate
```

(`migrations/20261213_120000_discovery_bookings.ts`, idempotent.)

## 3. Set your availability

Payload admin → **Bookings → Booking Availability**:

- **Weekly hours** – your normal week (pre-filled Mon–Fri 10:00–17:00).
- **Date ranges** – "Unavailable" for holidays; "Available" to set special
  hours for a range, e.g. 1–31 December 09:00–18:00. Turn off
  *Use weekly hours* to take bookings **only** inside "Available" ranges.
- **Rules** – call length (30), gap between calls, minimum notice, how far
  ahead people can book, max upcoming calls per email.
- **Meeting & emails** – Zoho or Jitsi, and who gets "new booking" emails.

Bookings appear under **Bookings → Bookings**. Setting one to *Cancelled*
frees the slot, deletes the Zoho meeting and emails the visitor a
cancellation that removes it from their calendar.

## How it works

| File | Purpose |
| --- | --- |
| `app/(frontend)/contact/actions.ts` | Server actions: free slots, booking, enquiry |
| `components/layouts/contact/contact-experience.tsx` | Questions, "book a call?" step, details form |
| `components/layouts/contact/slot-picker.tsx` | Calendar, time slots, "You're booked" screen |
| `lib/contact/*` | Enquiries (no call): answers, saving, emails |
| `lib/booking/slots.ts` | Turns availability + existing bookings into free slots |
| `lib/booking/service.ts` | Validates and saves a booking, creates the meeting, sends emails |
| `lib/booking/meeting.ts` | Zoho Meeting API with Jitsi fallback |
| `lib/booking/emails.ts`, `ics.ts` | Emails and calendar invites |
| `collections/Bookings.ts`, `globals/BookingSettings.ts` | Admin |

Double booking is prevented by a unique `slot_key` column, so two people
clicking the same slot at once can't both get it.
