import { useId } from 'react';
import { formatHours } from '../../lib/format';
import { answeredHours, type ReviewAnswer, type TaskGroup } from './reviewModel';
import { SessionTile } from './SessionTile';

/** One task of a saved review: its sessions side by side, and the hours it really took. */
export function TaskLane({
  group,
  heading,
  tz,
  answers,
  loggedH,
}: {
  group: TaskGroup;
  /** The task's title as shown. */
  heading: string;
  tz: string;
  answers: Record<string, ReviewAnswer | undefined>;
  /** Hours saved with the review. */
  loggedH: number | undefined;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-card border border-line p-2.5">
      <h3 id={id} className="truncate text-sm font-bold text-ink" title={group.title}>
        {heading}
      </h3>
      <p className="nums text-xs text-ink-muted">
        {loggedH === undefined ? 'No hours recorded' : `Took ${formatHours(loggedH)}, planned ${formatHours(answeredHours(group, answers))}`}
      </p>
      <ul className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))] gap-1.5">
        {group.blocks.map((b) => (
          <SessionTile key={b.id} block={b} tz={tz} value={answers[b.id]} />
        ))}
      </ul>
    </section>
  );
}
