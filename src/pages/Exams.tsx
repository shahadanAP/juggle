import { DateTime } from 'luxon';
import { DeadlineClashes, ExamSpacing } from '../components/radar/ExamScheduleSummary';
import { undatedExams } from '../components/radar/termTimelineModel';
import { PlanGate } from '../components/pipeline/PlanGate';
import { EmptyState, PageHeader } from '../components/ui';
import { withDeliverable } from '../components/week/addTaskModel';
import { useApp } from '../lib/appState';
import { buildPlanSchedule } from '../lib/engine';
import { DEFAULT_TIMEZONE, nowIso } from '../lib/format';
import { rebalance } from '../logic';
import type { UserState } from '../types';

function ExamTimeline({ state }: { state: UserState }) {
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const dated = input.courses.some((course) => course.deliverables.some((item) => item.due && item.status !== 'TBA'));
  const undated = undatedExams(input);
  const { updateState } = useApp();

  function setExamDate(id: string, date: string) {
    if (!date) return;
    const course = input.courses.find((c) => c.deliverables.some((d) => d.id === id));
    const found = course?.deliverables.find((d) => d.id === id);
    const localDue = DateTime.fromISO(`${date}T23:59`, { zone: tz });
    if (!course || !found || !localDue.isValid) return;
    const deliverable = { ...found, due: localDue.toUTC().toISO(), status: 'scheduled' as const };
    const now = nowIso();
    const schedule = state.schedule ?? buildPlanSchedule(input, { from: now });
    const { input: next, result } = rebalance(withDeliverable(input, course.id, deliverable), schedule, { type: 'edit_deliverable', deliverable }, now);
    updateState((s) => ({ ...s, input: next, schedule: result.schedule }));
  }

  return (
    <div>
      <PageHeader kicker="Exams" title="Exams & deadlines" className="mb-4" />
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

/** `/exams`: how exams and deadlines are spaced across the term, separate from the weekly Crunch Radar. */
export function Exams() {
  return (
    <PlanGate title="Exams" icon="calendar" noPlanText="Build a plan to see your exam timeline." loadingLabel="Loading exam dates…">
      {(state) => <ExamTimeline state={state} />}
    </PlanGate>
  );
}
