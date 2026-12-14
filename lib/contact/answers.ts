import { z } from "zod";
import { findGlobalCached } from "@/lib/cms/cache";
import { getContactPageData } from "@/lib/helper/get-contact-page-data.helper";

/** Answers from the contact page's question steps: step key → option values. */
export const projectAnswersSchema = z
  .record(z.string().max(80), z.array(z.string().max(80)).max(20))
  .optional()
  .default({});

export type ProjectAnswers = z.input<typeof projectAnswersSchema>;

export type AnsweredQuestion = { label: string; answer: string };

/**
 * Turns raw answer values into readable "Budget: £15k–£50k" pairs, using the
 * questions currently set up in the CMS. Unknown keys and values are dropped,
 * so a visitor can't inject arbitrary text through this field.
 */
export async function describeAnswers(
  answers: Record<string, string[]>,
): Promise<AnsweredQuestion[]> {
  const content = getContactPageData(await findGlobalCached("contactPage", 1));
  return content.steps.flatMap((step) => {
    const picked = new Set(answers[step.key] ?? []);
    const labels = step.options
      .filter((option) => picked.has(option.value))
      .map((option) => option.label);
    return labels.length > 0 ? [{ label: step.label, answer: labels.join(", ") }] : [];
  });
}

/** Plain-text version for admin fields, e.g. "Budget: £15k–£50k" per line. */
export function answersToText(answered: AnsweredQuestion[]): string {
  return answered.map(({ label, answer }) => `${label}: ${answer}`).join("\n");
}
