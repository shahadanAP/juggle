import { DateTime } from 'luxon';
import { DeadlineClashes, ExamSpacing } from '../radar/ExamScheduleSummary';
import { undatedExams } from '../radar/termTimelineModel';
import { EmptyState } from '../ui';
import { withDeliverable } from '../week/addTaskModel';
import { useApp } from '../../lib/appState';
import { buildPlanSchedule } from '../../lib/engine';
import { DEFAULT_TIMEZONE, nowIso } from '../../lib/format';
import { rebalance } from '../../logic';
import type { UserState } from '../../types';

/** Deadlines → Exams: how exams and deadlines are spaced across the term. */
export function ExamTimeline({ state }: { state: UserState }) {
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const dated = input.courses.some((course) => course.deliverables.some((item) => item.due && item.status !== 'TBA'));
  const undated = undatedExams(input);
  const { updateState } = useApp();

  function setExamDate(id: string, date: string, time: string) {
    if (!date) return;
    const course = input.courses.find((c) => c.deliverables.some((d) => d.id === id));
    const found = course?.deliverables.find((d) => d.id === id);
    const localDue = DateTime.fromISO(`${date}T${time || '09:00'}`, { zone: tz });
    if (!course || !found || !localDue.isValid) return;
    const deliverable = { ...found, due: localDue.toUTC().toISO(), status: 'scheduled' as const };
    const now = nowIso();
    const schedule = state.schedule ?? buildPlanSchedule(input, { from: now });
    const { input: next, result } = rebalance(withDeliverable(input, course.id, deliverable), schedule, { type: 'edit_deliverable', deliverable }, now);
    updateState((s) => ({ ...s, input: next, schedule: result.schedule }));
  }

  return (
    <div>
      {dated || undated.length > 0 ? (
        <div className="space-y-3">
          <ExamSpacing input={input} tz={tz} onSetDate={setExamDate} />
          <DeadlineClashes input={input} tz={tz} />
        </div>
      ) : (
        <EmptyState
          title="No dated exams or deadlines yet"
          description="Add a dated midterm, final or assignment to see how they're spaced across the term."
        />
      )}
    </div>
  );
}
