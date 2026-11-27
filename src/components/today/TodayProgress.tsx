import { formatHours, hoursBetween } from '../../lib/format';
import type { PlanBlock } from '../../types';
import type { CheckInAnswer } from './todayModel';

type Status = 'done' | 'partly' | 'not_done' | 'now' | 'ahead' | 'unanswered';

function statusOf(block: PlanBlock, answer: CheckInAnswer | undefined, now: number): Status {
  if (block.done) return 'done';
  // An answer can't be about a block that hasn't started yet (ids can repeat after a replan).
  if (Date.parse(block.start) > now) return 'ahead';
  if (answer === 'done') return 'done';
  if (answer === 'partly') return 'partly';
  if (answer === 'not_done') return 'not_done';
  if (Date.parse(block.end) <= now) return 'unanswered';
  return 'now';
}

const SHARE: Record<Status, number> = { done: 1, partly: 0.5, not_done: 0, now: 0, ahead: 0, unanswered: 0 };

/** Today's study in one figure: the share of planned study time done, from check-ins. */
export function TodayProgress({ blocks, answers, now }: { blocks: PlanBlock[]; answers: Record<string, CheckInAnswer>; now: string }) {
  if (blocks.length === 0) return null;
  const nowMs = Date.parse(now);
  const segments = blocks.map((block) => {
    const status = statusOf(block, answers[block.id], nowMs);
    const hours = hoursBetween(block.start, block.end);
    return { status, hours, doneHours: hours * SHARE[status] };
  });
  const planned = segments.reduce((sum, s) => sum + s.hours, 0);
  const done = segments.reduce((sum, s) => sum + s.doneHours, 0);
  const pct = planned > 0 ? Math.round((done / planned) * 100) : 0;
  const doneCount = segments.filter((s) => s.status === 'done').length;

  return (
    <section aria-labelledby="today-progress-title" className="mb-6">
      <h3 id="today-progress-title" className="meta text-ink-muted">Today&apos;s study</h3>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="nums font-display text-[40px] leading-none font-extrabold tracking-[-0.04em] text-ink">{pct}%</span>
        <span className="nums text-sm text-ink-muted">
          {formatHours(done)} of {formatHours(planned)} · {doneCount} of {segments.length} {segments.length === 1 ? 'block' : 'blocks'}
        </span>
      </p>
    </section>
  );
}
