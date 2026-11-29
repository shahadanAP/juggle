import type { RoomPlan } from '../../../logic';
import { formatHours, hoursBetween } from '../../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../../types';
import { ErrorState, LoadingState } from '../../ui';
import { Sheet } from '../Sheet';
import { LockList } from './LockList';
import { RoomCard } from './RoomCard';
import { useRoom } from './useRoom';

/**
 * "Make room": the work that didn't fit, what may change, and ways to fit more of it, each worked out
 * for real. Nothing changes until the student applies one.
 */
export function MakeRoom({
  input,
  schedule,
  paused,
  onLocks,
  onApply,
  onClose,
}: {
  input: PlannerInput;
  schedule: ScheduleResult;
  /** A plan change is waiting for the student's OK, so nothing new can be applied. */
  paused: boolean;
  onLocks: (next: PlannerInput) => void;
  onApply: (plan: RoomPlan) => void;
  onClose: () => void;
}) {
  const state = useRoom(input, schedule);
  const left = schedule.unplaced.reduce((sum, u) => sum + u.hours, 0);
  const late = schedule.blocks.filter((b) => b.title.endsWith('(catch-up)')).reduce((sum, b) => sum + hoursBetween(b.start, b.end), 0);
  return (
    <Sheet title="Make room" description={`${formatHours(left)} of work doesn't fit yet`} onClose={onClose}>
      <div className="space-y-5">
        <p className="text-sm text-ink-soft">
          Exams and graded work already go first.{late > 0 ? ` ${formatHours(late)} of reading and recruiting time catches up later in the term.` : ''}
        </p>
        <LockList input={input} onChange={onLocks} />
        <section aria-labelledby="room-ways">
          <h3 id="room-ways" className="mb-2 text-sm font-bold text-ink">Ways to fit more</h3>
          {paused ? <p className="mb-2 text-sm text-ink-soft">Accept or undo the change waiting on This week first.</p> : null}
          {state.status === 'working' ? <LoadingState label="Trying your options…" rows={2} /> : null}
          {state.status === 'failed' ? <ErrorState title="Suggestions didn't load" message="Your plan hasn't changed. Close this and try again." /> : null}
          {state.status === 'ready' && state.room.plans.length === 0 ? (
            <p className="rounded-card border border-dashed border-line-strong p-4 text-sm text-ink-soft">
              Nothing you've unlocked fits more. Unlock something above, or see the options under Unplaced hours: a shift swap, a smaller goal or a different grade target.
            </p>
          ) : null}
          {state.status === 'ready' && state.room.plans.length > 0 ? (
            <ul tabIndex={0} aria-label="Suggestions" className="flex snap-x gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] sm:overflow-visible">
              {state.room.plans.map((plan) => (
                <RoomCard key={plan.id} plan={plan} disabled={paused} onApply={() => onApply(plan)} />
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </Sheet>
  );
}
