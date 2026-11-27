// Message drafts (FR-15 manager shift change, FR-12 application follow-up): prompts and the code
// that turns the model's answer into a DraftResponse. The student edits and sends it themselves.
import type { DraftRequest, DraftResponse } from '../../../src/types/index.js';
import { followUpSubject } from './draftTemplate.js';
import type { ModelDraft } from './schemas.js';

const WELLBEING_RULE =
  '- Set wellbeing to true only if the data suggests the student is in severe distress or danger. Never counsel; still write the message.';

const INSTRUCTIONS: Record<DraftRequest['kind'], string> = {
  manager_shift_change: `TASK: Write a short message (3 to 5 sentences) from a student to their work manager asking to change a shift. The facts are inside the <data> tags.

Rules:
- Start with "Hi <managerName>," if a name is given, otherwise "Hi,".
- Name the dates exactly as given and say what the student is asking for (the request).
- Give only the reason provided, in a few words. Don't add personal details, health, grades or anything not in the data.
- Offer to help make it work: swap with a coworker, find cover or pick up a different shift.
- Polite and plain; not apologetic and not over-explaining. End with a thank-you. No signature line.
- subject is "" (this is a chat or text message). body is plain text with line breaks, no markdown.
${WELLBEING_RULE}`,
  application_follow_up: `TASK: Write a follow-up email from a student about a job application they sent. The facts are inside the <data> tags.

Rules:
- subject is short, e.g. "Following up: <role> application".
- body starts with "Hello," and then has 4 to 6 sentences: when they applied (only if appliedOn is given), that they are still interested in the role, an offer to send anything else that would help, and a polite question about the timeline.
- End the body with "Thank you for your time." then "Kind regards," and "[Your name]" on their own lines.
- Use only the facts in the data. Never invent achievements, names, dates or details about the company.
- Warm and professional, not pushy. Plain text with line breaks, no markdown.
${WELLBEING_RULE}`,
};

export function draftInstructions(kind: DraftRequest['kind']): string {
  return INSTRUCTIONS[kind];
}

/** The context as "key: value" lines for the <data> block. */
export function contextLines(ctx: Record<string, string>): string {
  return Object.entries(ctx)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');
}

/** A manager message never has a subject; a follow-up always does (code fills a missing one). */
export function toDraft(raw: ModelDraft, kind: DraftRequest['kind'], ctx: Record<string, string>): DraftResponse & { wellbeing?: true } {
  const body = raw.body.trim();
  const draft: DraftResponse & { wellbeing?: true } =
    kind === 'manager_shift_change'
      ? { body, source: 'llm' }
      : { subject: raw.subject.trim() || followUpSubject(ctx), body, source: 'llm' };
  if (raw.wellbeing) draft.wellbeing = true;
  return draft;
}
