import type { CollectionConfig } from "payload";
import { sendBookingCancellation } from "@/lib/booking/emails";
import { deleteZohoMeeting } from "@/lib/booking/meeting";
import { normalizeBookingSettings } from "@/lib/booking/settings";

const isAdmin = ({ req }: { req: { user?: unknown } }) => Boolean(req.user);

/**
 * Discovery-call bookings. Visitors never touch this collection directly:
 * the /contact page creates rows through a server action (lib/booking), and
 * only logged-in admins can read, edit or cancel them here.
 */
export const Bookings: CollectionConfig = {
  slug: "bookings",
  labels: { singular: "Booking", plural: "Bookings" },
  access: { read: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
  defaultSort: "-startsAt",
  admin: {
    group: "Bookings",
    useAsTitle: "name",
    defaultColumns: ["name", "email", "startsAt", "status", "meetingProvider"],
    description:
      "Free discovery calls booked from the contact page. Set a booking to Cancelled to free the slot and email the visitor.",
  },
  fields: [
    {
      type: "row",
      fields: [
        { name: "name", type: "text", required: true },
        { name: "email", type: "email", required: true, index: true },
        { name: "company", type: "text" },
      ],
    },
    { name: "notes", label: "What they want to build", type: "textarea" },
    {
      name: "answers",
      label: "Project answers",
      type: "textarea",
      admin: {
        readOnly: true,
        description: "What they picked in the contact page questions, if they booked from /contact.",
      },
    },
    {
      type: "row",
      fields: [
        {
          name: "startsAt",
          type: "date",
          required: true,
          index: true,
          admin: { date: { pickerAppearance: "dayAndTime", displayFormat: "EEE d MMM yyyy, HH:mm" } },
        },
        {
          name: "endsAt",
          type: "date",
          required: true,
          admin: { date: { pickerAppearance: "dayAndTime", displayFormat: "EEE d MMM yyyy, HH:mm" } },
        },
      ],
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "confirmed",
      index: true,
      enumName: "enum_bookings_status",
      options: [
        { label: "Confirmed", value: "confirmed" },
        { label: "Cancelled", value: "cancelled" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "visitorTimeZone",
      type: "text",
      admin: { position: "sidebar", readOnly: true },
    },
    {
      type: "collapsible",
      label: "Video call",
      fields: [
        { name: "meetingProvider", type: "text", admin: { readOnly: true } },
        { name: "meetingUrl", label: "Join link", type: "text" },
        { name: "hostMeetingUrl", label: "Host start link", type: "text" },
        { name: "meetingId", type: "text", admin: { readOnly: true } },
      ],
    },
    {
      name: "deliveryLog",
      type: "textarea",
      admin: {
        readOnly: true,
        description: "Problems sending emails or creating the meeting, if any.",
      },
    },
    {
      // Unique while confirmed, empty once cancelled: the database itself
      // stops two people booking the same slot at the same moment.
      name: "slotKey",
      type: "text",
      unique: true,
      admin: { hidden: true },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (data.status === "cancelled") {
          data.slotKey = null;
        } else if (data.startsAt) {
          data.slotKey = new Date(data.startsAt).toISOString();
        }
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req, context }) => {
        if (
          operation !== "update" ||
          context?.skipBookingEmails ||
          previousDoc?.status !== "confirmed" ||
          doc.status !== "cancelled"
        ) {
          return doc;
        }
        const settings = normalizeBookingSettings(
          await req.payload.findGlobal({ slug: "bookingSettings", req }),
        );
        if (doc.meetingProvider === "zoho" && doc.meetingId) {
          await deleteZohoMeeting(String(doc.meetingId));
        }
        const errors = await sendBookingCancellation(req.payload, settings, {
          id: doc.id,
          name: doc.name,
          email: doc.email,
          company: doc.company ?? null,
          notes: doc.notes ?? null,
          startsAt: Date.parse(doc.startsAt),
          endsAt: Date.parse(doc.endsAt),
          visitorTimeZone: doc.visitorTimeZone || settings.timeZone,
          meetingUrl: doc.meetingUrl ?? "",
          hostMeetingUrl: null,
        });
        if (errors.length > 0) {
          req.payload.logger.error({ msg: "Booking cancellation email failed", errors });
        }
        return doc;
      },
    ],
  },
};
