/**
 * The reply to the manager. Short and polite, with no reasons the student didn't choose to share.
 * The template is used when the AI draft is slow or unavailable; the student edits and sends it.
 */
import { formatDate, formatTimeRange } from '../../lib/format';
import type { DraftRequest, Shift } from '../../types';

export type ReplyAnswer = 'yes' | 'no' | 'other_time';

/** "Sat, Nov 28, 10:00 am – 4:00 pm" */
export function shiftWhen(shift: Pick<Shift, 'start' | 'end'>, tz: string): string {
  return `${formatDate(shift.start, tz)}, ${formatTimeRange(shift.start, shift.end, tz)}`;
}

/** "A or B" / "A, B or C" */
function orList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

export function replyRequest(answer: ReplyAnswer, shift: Shift, tz: string, others: Shift[] = []): DraftRequest {
  const context: Record<string, string> = { answer, shift: shiftWhen(shift, tz), job: shift.jobLabel };
  if (answer === 'other_time' && others.length > 0) context.otherTimes = orList(others.map((s) => shiftWhen(s, tz)));
  return { kind: 'shift_reply', context };
}

/** The same wording as the server's template for `shift_reply`. */
export function replyTemplate(req: DraftRequest): { body: string } {
  const { answer, shift = 'that shift', otherTimes } = req.context;
  if (answer === 'yes') return { body: `Hi, yes, I can work ${shift}. See you then!` };
  if (answer === 'other_time' && otherTimes) {
    return { body: `Hi, thanks for asking. I can't make ${shift}, but I could work ${otherTimes} instead. Would one of those work?` };
  }
  return { body: `Hi, thanks for asking. I can't make ${shift}, sorry. Let me know if another time comes up.` };
}
