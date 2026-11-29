import { DeadlineClashes, ExamSpacing } from '../components/radar/ExamScheduleSummary';
import { PlanGate } from '../components/pipeline/PlanGate';
import { EmptyState, PageHeader } from '../components/ui';
import { DEFAULT_TIMEZONE } from '../lib/format';
import type { UserState } from '../types';

function ExamTimeline({ state }: { state: UserState }) {
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const dated = input.courses.some((course) => course.deliverables.some((item) => item.due && item.status !== 'TBA'));

  return (
    <div>
      <PageHeader kicker="Exams" title="Exams & deadlines" className="mb-4" />
      {dated ? (
        <div className="space-y-3">
          <ExamSpacing input={input} tz={tz} />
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
