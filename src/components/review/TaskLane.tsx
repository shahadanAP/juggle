import { useId } from 'react';
import { formatHours } from '../../lib/format';
import type { PlanBlock } from '../../types';
import { answeredHours, countsHours, type ReviewAnswer, type TaskGroup } from './reviewModel';
import { SessionTile } from './SessionTile';

export interface HoursField {
  value: string;
  error?: string;
  onChange: (text: string) => void;
}

/** One task of the week: its sessions side by side, and the hours it really took. */
export function TaskLane({
  group,
  heading,
  tz,
  answers,
  onAnswer,
  hours,
  loggedH,
}: {
  group: TaskGroup;
  /** The task's title as shown (the full one is still read out). */
  heading: string;
  tz: string;
  answers: Record<string, ReviewAnswer | undefined>;
  /** Both absent for a saved review. */
  onAnswer?: (block: PlanBlock, value: ReviewAnswer) => void;
  hours?: HoursField;
  /** Hours saved with the review. */
  loggedH?: number;
}) {
  const id = useId();
  const counted = countsHours(group, answers);
  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 rounded-card border border-line p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`${id}-title`} className="truncate text-sm font-bold text-ink" title={group.title}>
            {heading}
          </h3>
          <p id={`${id}-hint`} className="nums text-xs text-ink-muted">
            {hours
              ? counted
                ? `Planned ${formatHours(answeredHours(group, answers))}`
                : 'Not counted yet'
              : loggedH === undefined
                ? 'No hours recorded'
                : `Took ${formatHours(loggedH)}, planned ${formatHours(answeredHours(group, answers))}`}
          </p>
        </div>
        {hours ? (
          <label className="flex shrink-0 items-center gap-1 text-xs text-ink-soft">
            <span>
              Hours<span className="sr-only"> it took: {group.title}</span>
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step={0.5}
              value={hours.value}
              disabled={!counted}
              aria-invalid={hours.error ? true : undefined}
              aria-describedby={hours.error ? `${id}-error` : `${id}-hint`}
              onChange={(e) => hours.onChange(e.target.value)}
              className={`nums min-h-10 w-16 rounded-control border-2 bg-paper-raised px-2 text-right text-sm font-bold text-ink focus:outline-none focus-visible:border-brand-700 disabled:opacity-50 ${hours.error ? 'border-over' : 'border-line-strong'}`}
            />
          </label>
        ) : null}
      </div>
      {hours?.error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-right text-xs font-medium text-over">
          {hours.error}
        </p>
      ) : null}
      <div className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))] gap-1.5">
        {group.blocks.map((b) => (
          <SessionTile key={b.id} block={b} tz={tz} value={answers[b.id]} onChange={onAnswer ? (v) => onAnswer(b, v) : undefined} />
        ))}
      </div>
    </section>
  );
}
