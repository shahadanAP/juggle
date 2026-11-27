// Deterministic drafts (no AI), used when Gemini is slow, fails or returns something unusable.
// Built only from the allowed context keys. The app never sends anything itself.
import type { DraftRequest, DraftResponse } from '../../../src/types/index.js';

/** The only context keys each kind may use (data minimisation): everything else is ignored. */
export const DRAFT_KEYS: Record<DraftRequest['kind'], readonly string[]> = {
  manager_shift_change: ['managerName', 'dates', 'request', 'reason'],
  application_follow_up: ['company', 'role', 'appliedOn'],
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

export function draftTemplate(kind: DraftRequest['kind'], ctx: Record<string, string>): DraftResponse {
  if (kind === 'manager_shift_change') {
    const dates = ctx.dates ?? 'the dates I am scheduled';
    const ask = ctx.request ? ` My request: ${ctx.request.charAt(0).toLowerCase()}${ctx.request.slice(1)}.` : '';
    return {
      body: [
        ctx.managerName ? `Hi ${ctx.managerName},` : 'Hi,',
        '',
        `Could we look at my schedule for ${dates}?${ask} I have ${ctx.reason ?? 'a scheduling conflict'}, and I wanted to ask as early as I could.`,
        '',
        'If it helps, I can ask around for cover or pick up a different shift. Thank you for considering it.',
      ].join('\n'),
      source: 'template',
    };
  }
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
