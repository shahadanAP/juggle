// Message drafts (FR-12 application follow-up, and replies to a manager about a shift): prompts and the code
// that turns the model's answer into a DraftResponse. The student edits and sends it themselves.
import type { DraftRequest, DraftResponse } from '../../../src/types/index.js';
import { followUpSubject } from './draftTemplate.js';
import type { ModelDraft } from './schemas.js';

const WELLBEING_RULE =
  '- Set wellbeing to true only if the data suggests the student is in severe distress or danger. Never counsel; still write the message.';

const INSTRUCTIONS: Record<DraftRequest['kind'], string> = {
  application_follow_up: `TASK: Write a follow-up email from a student about a job application they sent. The facts are inside the <data> tags.

Rules:
- subject is short, e.g. "Following up: <role> application".
- body starts with "Hello," and then has 4 to 6 sentences: when they applied (only if appliedOn is given), that they are still interested in the role, an offer to send anything else that would help, and a polite question about the timeline.
- End the body with "Thank you for your time." then "Kind regards," and "[Your name]" on their own lines.
- Use only the facts in the data. Never invent achievements, names, dates or details about the company.
- Warm and professional, not pushy. Plain text with line breaks, no markdown.
${WELLBEING_RULE}`,
  shift_reply: `TASK: Write a short text message from a student to their manager, answering a request to work a shift. The facts are inside the <data> tags.

Rules:
- answer is "yes" (they can work it), "no" (they can't) or "other_time" (they can't, and offer the times in otherTimes instead).
- subject is an empty string: this is a text message, not an email.
- body is 1 to 3 short sentences, starting with "Hi,". Name the shift time exactly as given. For other_time, offer every time in otherTimes and ask if one works.
- Never give a reason or excuse (no school, exams, study, health or immigration rules): the student shares reasons themselves if they want to.
- Friendly and plain. No sign-off, no name, no markdown, no emoji.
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

/** A follow-up always has a subject (code fills a missing one); a shift reply never does. */
export function toDraft(raw: ModelDraft, kind: DraftRequest['kind'], ctx: Record<string, string>): DraftResponse & { wellbeing?: true } {
  const body = raw.body.trim();
  // A shift reply is a text message: it never has a subject.
  const draft: DraftResponse & { wellbeing?: true } =
    kind === 'shift_reply' ? { body, source: 'llm' } : { subject: raw.subject.trim() || followUpSubject(ctx), body, source: 'llm' };
  if (raw.wellbeing) draft.wellbeing = true;
  return draft;
}
