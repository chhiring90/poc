import type { CollectionConfig } from "payload";

const isAdmin = ({ req }: { req: { user?: unknown } }) => Boolean(req.user);

/**
 * Project briefs sent from the /contact form by visitors who chose not to book
 * a call. Created by a server action (lib/contact/service.ts), so the form is
 * kept even if the notification email fails. Only admins can read them.
 */
export const Enquiries: CollectionConfig = {
  slug: "enquiries",
  labels: { singular: "Enquiry", plural: "Enquiries" },
  access: { read: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
  defaultSort: "-createdAt",
  admin: {
    group: "Bookings",
    useAsTitle: "name",
    defaultColumns: ["name", "email", "company", "createdAt"],
    description:
      "Project briefs from the contact form (visitors who didn't book a call). Each one is also emailed to the Booking Availability notify list.",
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
    {
      name: "answers",
      label: "Project answers",
      type: "textarea",
      admin: { readOnly: true },
    },
    { name: "message", type: "textarea" },
    {
      name: "deliveryLog",
      type: "textarea",
      admin: {
        readOnly: true,
        position: "sidebar",
        description: "Problems sending the emails, if any.",
      },
    },
  ],
};
