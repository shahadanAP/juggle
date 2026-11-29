import { formatDayTime, formatTimeRange } from '../../lib/format';
import type { ISODateTime } from '../../types';
import { isSitting } from './exams';
import { durationText, runHours, type Run } from './gridModel';
import { itemKindLabel } from './weekText';

/**
 * What a block holds, shown beside it while it is pointed at or focused. Visual only: the block's
 * button already says the same to screen readers, and clicking it opens everything.
 */
export function BlockPeek({ run, tz, movedFrom, side, up }: { run: Run; tz: string; movedFrom?: ISODateTime; side: 'left' | 'right'; /** Grow upwards, for blocks near the bottom. */ up: boolean }) {
  const first = run.items[0];
  const block = first.kind === 'block' ? first.block : undefined;
  const kind = isSitting(first) ? 'Exam' : itemKindLabel(first);
  return (
    <div
      aria-hidden="true"
      data-testid="peek"
      className={`pointer-events-none absolute z-10 w-56 rounded-card bg-ink px-3 py-2.5 text-left text-paper shadow-float ${side === 'right' ? 'left-full ml-1.5' : 'right-full mr-1.5'} ${up ? 'bottom-0' : 'top-0'}`}
    >
      <p className="text-sm leading-snug font-bold">{first.title}</p>
      <p className="nums mt-1 text-xs">{formatTimeRange(run.start, run.end, tz)}</p>
      <p className="nums text-xs opacity-80">
        {kind} · {durationText(runHours(run))}
        {run.items.length > 1 ? ` in ${run.items.length} blocks` : ''}
      </p>
      {first.kind === 'shift' && first.projected ? <p className="mt-1 text-xs opacity-80">Estimate from your usual week</p> : null}
      {block?.done ? <p className="mt-1 text-xs opacity-80">Done</p> : block?.pinned ? <p className="mt-1 text-xs opacity-80">Pinned: Juggle won&apos;t move it</p> : null}
      {movedFrom ? <p className="mt-1 text-xs opacity-80">Was {formatDayTime(movedFrom, tz)}</p> : null}
    </div>
  );
}
