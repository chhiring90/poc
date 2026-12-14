import config from "@payload-config";
import { getPayload, type Payload } from "payload";
import { z } from "zod";
import {
  adminRecipients,
  escapeHtml,
  fromAddress,
  layout,
  link,
} from "@/lib/booking/emails";
import { normalizeBookingSettings } from "@/lib/booking/settings";
import {
  answersToText,
  describeAnswers,
  projectAnswersSchema,
  type AnsweredQuestion,
} from "@/lib/contact/answers";

export const enquiryInputSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  company: z.string().trim().max(160).optional().default(""),
  message: z.string().trim().max(2000).optional().default(""),
  answers: projectAnswersSchema,
  /** Honeypot: hidden from people, bots tend to fill it in. */
  website: z.string().optional().default(""),
});

export type EnquiryInput = z.input<typeof enquiryInputSchema>;
export type EnquiryResult = { ok: true } | { ok: false; error: string };

type Enquiry = z.output<typeof enquiryInputSchema> & { answered: AnsweredQuestion[] };

/** Saves a contact-form brief, emails it to the team and thanks the visitor. */
export async function createEnquiry(input: EnquiryInput): Promise<EnquiryResult> {
  const parsed = enquiryInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your details." };
  }
  // Bots get a normal-looking success and nothing is saved or sent.
  if (parsed.data.website) return { ok: true };

  const enquiry: Enquiry = {
    ...parsed.data,
    answered: await describeAnswers(parsed.data.answers),
  };
  const payload = await getPayload({ config });

  let saved: { id: string | number } | null = null;
  try {
    saved = await payload.create({
      collection: "enquiries",
      data: {
        name: enquiry.name,
        email: enquiry.email,
        company: enquiry.company || undefined,
        message: enquiry.message || undefined,
        answers: answersToText(enquiry.answered) || undefined,
      },
    });
  } catch (error) {
    payload.logger.error({ msg: "Enquiry save failed", err: error });
  }

  const errors = await sendEnquiryEmails(payload, enquiry);
  if (errors.length > 0) {
    payload.logger.error({ msg: "Enquiry email failed", errors });
    if (saved) {
      await payload
        .update({ collection: "enquiries", id: saved.id, data: { deliveryLog: errors.join("\n") } })
        .catch(() => undefined);
    }
  }

  // Only fail when the brief reached neither the database nor the team inbox.
  const teamEmailFailed = errors.some((e) => e.startsWith("team email"));
  if (!saved && teamEmailFailed) {
    return { ok: false, error: "Something went wrong sending your brief. Please try again or email us." };
  }
  return { ok: true };
}

async function sendEnquiryEmails(payload: Payload, enquiry: Enquiry): Promise<string[]> {
  const errors: string[] = [];
  const settings = normalizeBookingSettings(
    await payload.findGlobal({ slug: "bookingSettings", depth: 0 }).catch(() => null),
  );
  const admins = adminRecipients(payload, settings);
  const projectRows = enquiry.answered.map(
    ({ label, answer }) => [label, escapeHtml(answer)] as [string, string],
  );

  if (admins.length > 0) {
    try {
      await payload.sendEmail({
        to: admins,
        replyTo: { name: enquiry.name, address: enquiry.email },
        subject: `New project enquiry: ${enquiry.name}${enquiry.company ? ` (${enquiry.company})` : ""}`,
        text: [
          `${enquiry.name} <${enquiry.email}> sent a project brief from the contact form.`,
          enquiry.company ? `Company: ${enquiry.company}` : "",
          enquiry.answered.length > 0 ? `\n${answersToText(enquiry.answered)}` : "",
          enquiry.message ? `\nMessage:\n${enquiry.message}` : "",
          "\nReply to this email to answer them directly.",
        ]
          .filter(Boolean)
          .join("\n"),
        html: layout(
          "New project enquiry",
          [
            ["Who", `${escapeHtml(enquiry.name)} &lt;${link(`mailto:${enquiry.email}`, enquiry.email)}&gt;`],
            ...(enquiry.company ? [["Company", escapeHtml(enquiry.company)] as [string, string]] : []),
            ...projectRows,
            ...(enquiry.message
              ? [["Message", escapeHtml(enquiry.message).replace(/\n/g, "<br>")] as [string, string]]
              : []),
          ],
          "Reply to this email to answer them directly. It's also saved in Payload admin → Enquiries.",
        ),
      });
    } catch (error) {
      errors.push(`team email: ${error instanceof Error ? error.message : String(error)}`);
    }
  } else {
    errors.push("team email: no recipient (set Booking Availability → notify emails or SMTP_FROM)");
  }

  try {
    await payload.sendEmail({
      to: { name: enquiry.name, address: enquiry.email },
      replyTo: admins[0] || fromAddress(payload) || undefined,
      subject: `Thanks, we've got your project brief`,
      text: [
        `Hi ${enquiry.name},`,
        "",
        `Thanks for telling us about your project. We'll get back to you within one business day.`,
        enquiry.answered.length > 0 ? `\nWhat you told us:\n${answersToText(enquiry.answered)}` : "",
        "",
        "Want to add anything? Just reply to this email.",
      ].join("\n"),
      html: layout(
        "We've got your project brief",
        projectRows,
        `Hi ${escapeHtml(enquiry.name)}, thanks for telling us about your project. We'll get back to you within one business day. Want to add anything? Just reply to this email.`,
      ),
    });
  } catch (error) {
    errors.push(`visitor email: ${error instanceof Error ? error.message : String(error)}`);
  }

  return errors;
}
