// Deterministic drafts (no AI), used when Gemini is slow, fails or returns something unusable.
// Built only from the allowed context keys. The app never sends anything itself.
import type { DraftRequest, DraftResponse } from '../../../src/types/index.js';

/** The only context keys each kind may use (data minimisation): everything else is ignored. */
export const DRAFT_KEYS: Record<DraftRequest['kind'], readonly string[]> = {
  application_follow_up: ['company', 'role', 'appliedOn'],
  shift_reply: ['answer', 'shift', 'job', 'otherTimes'],
};

/** The allowed, non-blank context values for this kind. */
export function pickContext(req: DraftRequest): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of DRAFT_KEYS[req.kind]) {
    const value = req.context[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}

export function followUpSubject(ctx: Record<string, string>): string {
  return `Following up: ${ctx.role ?? 'my'} application`;
}

/** A short text to a manager about a shift: yes, no, or another time. No subject, no reasons. */
export function shiftReplyTemplate(ctx: Record<string, string>): DraftResponse {
  const shift = ctx.shift ?? 'that shift';
  let body: string;
  if (ctx.answer === 'yes') body = `Hi, yes, I can work ${shift}. See you then!`;
  else if (ctx.answer === 'other_time' && ctx.otherTimes) {
    body = `Hi, thanks for asking. I can't make ${shift}, but I could work ${ctx.otherTimes} instead. Would one of those work?`;
  } else body = `Hi, thanks for asking. I can't make ${shift}, sorry. Let me know if another time comes up.`;
  return { body, source: 'template' };
}

export function draftTemplate(kind: DraftRequest['kind'], ctx: Record<string, string>): DraftResponse {
  if (kind === 'shift_reply') return shiftReplyTemplate(ctx);
  const role = ctx.role ?? 'the role';
  const company = ctx.company ?? 'your company';
  const when = ctx.appliedOn ? ` on ${ctx.appliedOn}` : '';
  return {
    subject: followUpSubject(ctx),
    body: [
      'Hello,',
      '',
      `I applied for ${role} at ${company}${when} and wanted to follow up. I'm still very interested in the role. Please let me know if there is anything else I can send that would help. I would also appreciate any update on the timeline.`,
      '',
      'Thank you for your time.',
      '',
      'Kind regards,',
      '[Your name]',
    ].join('\n'),
    source: 'template',
  };
}
