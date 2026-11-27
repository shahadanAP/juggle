import { formatHours, formatTime, formatTimeRange, hoursBetween } from '../../lib/format';
import type { Course, PlanBlock } from '../../types';
import { courseIdForTask } from '../../lib/courseColor';
import type { CheckInAnswer } from './todayModel';

/** Hatching for blocks answered "not done": grey, never red (no guilt), and readable without colour. */
const MISSED = 'repeating-linear-gradient(135deg, var(--color-line-strong) 0 2px, transparent 2px 6px)';

type Status = 'done' | 'partly' | 'not_done' | 'now' | 'ahead' | 'unanswered';
const WORD: Record<Status, string> = {
  done: 'Done',
  partly: 'Partly done',
  not_done: 'Not done',
  now: 'On now',
  ahead: 'Coming up',
  unanswered: 'Not checked in yet',
};

function statusOf(block: PlanBlock, answer: CheckInAnswer | undefined, now: number): Status {
  if (block.done) return 'done';
  // An answer can't be about a block that hasn't started yet (ids can repeat after a replan).
  if (Date.parse(block.start) > now) return 'ahead';
  if (answer === 'done') return 'done';
  if (answer === 'partly') return 'partly';
  if (answer === 'not_done') return 'not_done';
  if (Date.parse(block.end) <= now) return 'unanswered';
  return Date.parse(block.start) <= now ? 'now' : 'ahead';
}

const SHARE: Record<Status, number> = { done: 1, partly: 0.5, not_done: 0, now: 0, ahead: 0, unanswered: 0 };

/**
 * Today's study in one view: a big percentage of planned study time done, and a time axis from the first
 * block's start to the last one's end with each block at its real time. Blocks fill as work is done; the
 * block on now is outlined.
 */
export function TodayProgress({
  blocks,
  answers,
  now,
  tz,
  courses,
}: {
  blocks: PlanBlock[];
  answers: Record<string, CheckInAnswer>;
  now: string;
  tz: string;
  courses: Course[];
}) {
  if (blocks.length === 0) return null;
  const nowMs = Date.parse(now);
  const segments = [...blocks]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((block) => {
      const status = statusOf(block, answers[block.id], nowMs);
      const hours = hoursBetween(block.start, block.end);
      const code = courses.find((c) => c.id === courseIdForTask(block.taskId, courses))?.code;
      return { block, status, hours, doneHours: hours * SHARE[status], code };
    });
  const planned = segments.reduce((sum, s) => sum + s.hours, 0);
  const done = segments.reduce((sum, s) => sum + s.doneHours, 0);
  const pct = planned > 0 ? Math.round((done / planned) * 100) : 0;
  const doneCount = segments.filter((s) => s.status === 'done').length;
  const waiting = segments.some((s) => s.status === 'unanswered');
  const t0 = Date.parse(segments[0].block.start);
  const span = Math.max(...segments.map((s) => Date.parse(s.block.end))) - t0;
  const pos = (iso: string) => ((Date.parse(iso) - t0) / span) * 100;
  // Until something has ended (or been answered) a percentage can only say 0%, so say what's planned instead.
  const started = segments.some((s) => Date.parse(s.block.end) <= nowMs || s.status === 'done' || s.status === 'partly' || s.status === 'not_done');
  const summary = `${pct}% of today's study done: ${formatHours(done)} of ${formatHours(planned)}, ${doneCount} of ${segments.length} blocks.`;

  return (
    <section aria-labelledby="today-progress-title" className="mb-6">
      <h3 id="today-progress-title" className="meta text-ink-muted">Today&apos;s study</h3>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {started ? (
          <>
            <span className="nums font-display text-[40px] leading-none font-extrabold tracking-[-0.04em] text-ink">{pct}%</span>
            <span className="nums text-sm text-ink-muted">
              {formatHours(done)} of {formatHours(planned)} · {doneCount} of {segments.length} {segments.length === 1 ? 'block' : 'blocks'}
            </span>
          </>
        ) : (
          <>
            <span className="nums font-display text-[32px] leading-none font-extrabold tracking-[-0.03em] text-ink">{formatHours(planned)} planned</span>
            <span className="nums text-sm text-ink-muted">first at {formatTime(segments[0].block.start, tz)}</span>
          </>
        )}
      </p>
      <ol aria-label={summary} className="relative mt-3 h-3 before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-line">
        {segments.map(({ block, status, hours, doneHours, code }) => {
          const label = `${code ? `${code} · ` : ''}${block.title} · ${formatTimeRange(block.start, block.end, tz)} · ${WORD[status]}`;
          return (
            <li
              key={block.id}
              tabIndex={0}
              title={label}
              aria-label={label}
              style={{
                left: `${pos(block.start)}%`,
                width: `max(8px, calc(${pos(block.end) - pos(block.start)}% - 2px))`,
                backgroundImage: status === 'not_done' ? MISSED : undefined,
              }}
              className={`absolute inset-y-0 overflow-hidden rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${status === 'not_done' ? 'bg-paper-sunk' : status === 'now' ? 'bg-brand-300' : 'bg-line'}`}
            >
              <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-700" style={{ width: `${(doneHours / hours) * 100}%` }} />
            </li>
          );
        })}
      </ol>
      <p className="nums mt-1.5 flex justify-between text-xs text-ink-muted" aria-hidden="true">
        <span>{formatTime(segments[0].block.start, tz)}</span>
        <span>{formatTime(segments[segments.length - 1].block.end, tz)}</span>
      </p>
      {waiting ? <p className="mt-1 text-[13px] text-ink-muted">Check in to count what you&apos;ve done.</p> : null}
    </section>
  );
}
