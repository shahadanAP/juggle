import { formatDate, formatTimeRange } from '../../lib/format';
import type { PlanBlock } from '../../types';
import { Icon } from '../ui';
import { ANSWERS, type ReviewAnswer } from './reviewModel';

/** The tile's look for each answer; the icon and word say it too. */
const LOOK: Record<ReviewAnswer, string> = {
  done: 'border-brand-600 bg-brand-100',
  partial: 'border-brand-300 bg-brand-50',
  skipped: 'border-line-strong bg-paper-sunk',
};

/** One session of a saved review: when it was and what happened. */
export function SessionTile({ block, tz, value }: { block: PlanBlock; tz: string; value: ReviewAnswer | undefined }) {
  const answer = ANSWERS.find((a) => a.value === value);
  return (
    <li className={`nums min-w-0 rounded-card border-2 px-2 py-1.5 text-xs leading-snug ${value ? LOOK[value] : 'border-dashed border-line-strong bg-paper-raised'}`}>
      <span className="block font-bold text-ink">{formatDate(block.start, tz)}</span>
      <span className="block truncate text-ink-soft">{formatTimeRange(block.start, block.end, tz)}</span>
      <span className={`mt-1 flex items-center gap-1 font-semibold ${answer ? 'text-ink' : 'text-ink-muted'}`}>
        {answer ? <Icon name={answer.icon} size={14} strokeWidth={2.4} /> : null}
        {answer?.label ?? 'Not answered'}
      </span>
    </li>
  );
}
