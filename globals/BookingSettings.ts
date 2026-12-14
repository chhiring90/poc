import type { GlobalConfig, Validate } from "payload";
import { WEEKDAYS } from "@/lib/booking/time";

const isAdmin = ({ req }: { req: { user?: unknown } }) => Boolean(req.user);

const validateClock: Validate = (value) => {
  if (value == null || value === "") return true;
  return /^([01]?\d|2[0-3]):[0-5]\d$|^24:00$/.test(String(value).trim())
    ? true
    : "Use 24-hour time, e.g. 09:00 or 17:30.";
};

const validateTimeZone: Validate = (value) => {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: String(value) });
    return true;
  } catch {
    return 'Use a time zone name such as "Europe/London" or "America/New_York".';
  }
};

const dayOptions = WEEKDAYS.map((day) => ({
  label: day[0].toUpperCase() + day.slice(1),
  value: day,
}));

/** When you can be booked for the free discovery call, edited in admin. */
export const BookingSettings: GlobalConfig = {
  slug: "bookingSettings",
  label: "Booking Availability",
  access: { read: isAdmin, update: isAdmin },
  admin: {
    group: "Bookings",
    description:
      "Controls the free discovery-call booking on the contact page (/contact). Times are in the time zone below; visitors see them converted to their own time.",
  },
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          label: "Availability",
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "enabled",
                  label: "Accept bookings",
                  type: "checkbox",
                  defaultValue: true,
                },
                {
                  name: "useWeeklyHours",
                  label: "Use weekly hours",
                  type: "checkbox",
                  defaultValue: true,
                  admin: {
                    description:
                      "Turn off to take bookings only on dates covered by an “Available” period below (e.g. only in December).",
                  },
                },
              ],
            },
            {
              name: "timezone",
              type: "text",
              required: true,
              defaultValue: "Europe/London",
              validate: validateTimeZone,
            },
            {
              name: "weeklyHours",
              label: "Weekly hours",
              type: "array",
              admin: {
                description:
                  "Your regular hours. Add a day more than once for split hours (e.g. 09:00–12:00 and 14:00–17:00).",
                initCollapsed: false,
              },
              defaultValue: [
                { day: "monday", start: "10:00", end: "17:00" },
                { day: "tuesday", start: "10:00", end: "17:00" },
                { day: "wednesday", start: "10:00", end: "17:00" },
                { day: "thursday", start: "10:00", end: "17:00" },
                { day: "friday", start: "10:00", end: "17:00" },
              ],
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "day",
                      type: "select",
                      required: true,
                      enumName: "enum_booking_settings_weekly_hours_day",
                      options: dayOptions,
                    },
                    {
                      name: "start",
                      type: "text",
                      required: true,
                      validate: validateClock,
                      admin: { placeholder: "09:00" },
                    },
                    {
                      name: "end",
                      type: "text",
                      required: true,
                      validate: validateClock,
                      admin: { placeholder: "17:00" },
                    },
                  ],
                },
              ],
            },
            {
              name: "dateOverrides",
              label: "Date ranges (holidays, special availability)",
              type: "array",
              admin: {
                description:
                  "“Unavailable” blocks every slot in the range (holidays). “Available” replaces the weekly hours with the hours given, for every day in the range (e.g. 1–31 December, 09:00–18:00).",
              },
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "type",
                      type: "select",
                      required: true,
                      defaultValue: "unavailable",
                      enumName: "enum_booking_settings_date_overrides_type",
                      options: [
                        { label: "Unavailable", value: "unavailable" },
                        { label: "Available", value: "available" },
                      ],
                    },
                    { name: "label", type: "text", admin: { placeholder: "e.g. Christmas break" } },
                  ],
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "from",
                      type: "date",
                      required: true,
                      admin: { date: { pickerAppearance: "dayOnly", displayFormat: "d MMM yyyy" } },
                    },
                    {
                      name: "to",
                      type: "date",
                      required: true,
                      admin: { date: { pickerAppearance: "dayOnly", displayFormat: "d MMM yyyy" } },
                    },
                    {
                      name: "start",
                      type: "text",
                      validate: validateClock,
                      admin: {
                        placeholder: "09:00",
                        condition: (_, sibling) => sibling?.type === "available",
                      },
                    },
                    {
                      name: "end",
                      type: "text",
                      validate: validateClock,
                      admin: {
                        placeholder: "17:00",
                        condition: (_, sibling) => sibling?.type === "available",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: "Rules",
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "slotMinutes",
                  label: "Call length (minutes)",
                  type: "number",
                  defaultValue: 30,
                  min: 10,
                  max: 240,
                },
                {
                  name: "bufferMinutes",
                  label: "Gap between calls (minutes)",
                  type: "number",
                  defaultValue: 0,
                  min: 0,
                  max: 120,
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "minNoticeHours",
                  label: "Minimum notice (hours)",
                  type: "number",
                  defaultValue: 12,
                  min: 0,
                },
                {
                  name: "maxDaysAhead",
                  label: "Bookable up to (days ahead)",
                  type: "number",
                  defaultValue: 60,
                  min: 1,
                  max: 365,
                },
                {
                  name: "maxUpcomingPerEmail",
                  label: "Max upcoming calls per email",
                  type: "number",
                  defaultValue: 2,
                  min: 1,
                },
              ],
            },
          ],
        },
        {
          label: "Meeting & emails",
          fields: [
            {
              name: "hostName",
              label: "Host name",
              type: "text",
              defaultValue: "POC Tech",
              admin: { description: "Shown in emails and calendar invites." },
            },
            {
              name: "meetingProvider",
              label: "Video call",
              type: "select",
              defaultValue: "zoho",
              enumName: "enum_booking_settings_meeting_provider",
              options: [
                { label: "Zoho Meeting (falls back to Jitsi if Zoho fails)", value: "zoho" },
                { label: "Jitsi Meet (free, no account needed)", value: "jitsi" },
              ],
            },
            {
              name: "notifyEmails",
              label: "Send new-booking emails to",
              type: "array",
              admin: {
                description: "Leave empty to use the SMTP sender address (SMTP_FROM / SMTP_USER).",
              },
              fields: [{ name: "email", type: "email", required: true }],
            },
          ],
        },
      ],
    },
  ],
};
