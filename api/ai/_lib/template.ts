// Deterministic rebalance explanation (no AI): used when Gemini is slow, fails, or returns
// something unusable. Built only from the change and the diff. At most 3 sentences.
import type { ChangeEvent, ExplainRequest, ExplainResponse } from '../../../src/types/index.js';

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function describeChange(change: ChangeEvent): string {
  switch (change.type) {
    case 'add_event':
      return `You added "${change.event.title}".`;
    case 'remove_event':
      return 'You removed an event from your week.';
    case 'add_shift':
      return `You added a ${change.shift.jobLabel} shift.`;
    case 'confirm_week_shifts':
      return "You confirmed this week's roster.";
    case 'checkin':
      return "You checked in on today's plan.";
    case 'edit_deliverable':
      return `You updated "${change.deliverable.title}".`;
  }
}

export const PROTECTED_UNTOUCHED = 'Your protected time was untouched.';
export const PROTECTED_TOUCHED = 'Some protected time was affected, so please check the changes.';

export function explainTemplate(req: ExplainRequest): ExplainResponse {
  const { diff } = req;
  const sentences = [describeChange(req.change)];
  const moved = diff.moved.length;
  if (moved > 0) {
    const first = diff.moved[0].title;
    sentences.push(
      moved === 1
        ? `To make room, Juggle moved "${first}" to another free time.`
        : `To make room, Juggle moved ${plural(moved, 'study block')}, including "${first}".`,
    );
  } else if (diff.added.length > 0 || diff.removed.length > 0) {
    const parts: string[] = [];
    if (diff.added.length > 0) parts.push(`added ${plural(diff.added.length, 'block')}`);
    if (diff.removed.length > 0) parts.push(`removed ${plural(diff.removed.length, 'block')}`);
    sentences.push(`Juggle ${parts.join(' and ')} to keep the plan realistic.`);
  } else {
    sentences.push('Nothing else in your plan needed to move.');
  }
  sentences.push(diff.protectedTouched ? PROTECTED_TOUCHED : PROTECTED_UNTOUCHED);
  return { text: sentences.join(' '), source: 'template' };
}
