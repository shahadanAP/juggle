import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatHours } from '../../lib/format';
import { planMoreTime, typeWord, weakAreas } from '../../logic/weakAreas';
import type { PlannerInput, ScheduleResult } from '../../types';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Button, Icon } from '../ui';

const unplaced = (s: ScheduleResult | null) => (s?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);

/**
 * What the marks so far say: courses under their target, the kind of work holding each one back, and a
 * one-tap "plan more time" that can be undone. Hidden until a mark is entered and something is behind.
 */
export function MarksInsight({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const { canUndo, updateInput, setSchedule } = useApp();
  const weak = useMemo(() => weakAreas(input), [input]);
  const [undo, setUndo] = useState<{ code: string; input: PlannerInput; schedule: ScheduleResult | null } | null>(null);

  if (weak.length === 0 && !undo) return null;

  function apply(courseId: string, code: string) {
    const changed = planMoreTime(input, courseId);
    const rebuilt = rebuildPlan(changed, schedule, now, { release: (b) => !b.pinned });
    if (rebuilt.stale) return;
    setUndo({ code, input, schedule });
    updateInput(() => changed);
    setSchedule(rebuilt.schedule);
  }

  function revert() {
    if (!undo) return;
    updateInput(() => undo.input);
    setSchedule(undo.schedule);
    setUndo(null);
  }

  return (
    <section aria-labelledby="marks-title" className="rounded-card border border-line bg-paper-raised p-4 shadow-card">
      <h2 id="marks-title" className="meta text-ink-muted">What your marks say</h2>
      {undo ? (
        <div role="status" className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-control bg-ok-bg px-3 py-2.5 text-sm font-semibold text-ink">
          <span>More prep time is planned for {undo.code}.</span>
          <Button size="sm" variant="secondary" onClick={revert}>
            Undo
          </Button>
        </div>
      ) : null}
      <ul className="mt-2 space-y-3">
        {weak.map((w) => {
          const preview = w.canRaise ? rebuildPlan(planMoreTime(input, w.course.id), schedule, now, { release: (b) => !b.pinned }) : null;
          return (
            <li key={w.course.id} className="rounded-control bg-paper-sunk p-3">
              <p className="font-bold text-ink">
                {w.course.code}: <span className="nums">{Math.round(w.avgPct)}%</span> so far, aiming for <span className="nums">{w.targetPct}%</span>
              </p>
              {w.weakest ? <p className="mt-0.5 text-sm text-ink-soft">Your {typeWord(w.weakest.type)} are the lowest, at <span className="nums">{Math.round(w.weakest.avgPct)}%</span>.</p> : null}
              {w.canRaise && preview && !preview.stale ? (
                <>
                  <p className="nums mt-1 text-sm text-ink-soft">
                    Planning more time for it: work that doesn&apos;t fit goes from {formatHours(unplaced(schedule))} to {formatHours(unplaced(preview.schedule))}.
                  </p>
                  <Button className="mt-2" size="sm" disabled={canUndo} onClick={() => apply(w.course.id, w.course.code)} icon={<Icon name="plus" size={16} />}>
                    Plan more time for {w.course.code}
                  </Button>
                </>
              ) : (
                <p className="mt-1 text-sm text-ink-soft">{w.canRaise ? 'Planning isn’t available right now.' : 'It is already planned as a heavy course. Open the course to see what the rest needs.'}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
