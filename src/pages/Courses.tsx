import { useState } from 'react';
import { CourseCardGrid } from '../components/courses/CourseCardGrid';
import { CourseDetail } from '../components/courses/CourseDetail';
import { PlanGate } from '../components/pipeline/PlanGate';
import { useNow } from '../components/today/useNow';
import { PageHeader } from '../components/ui';
import type { UserState } from '../types';

function CoursesView({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const now = useNow();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = input.courses.find((c) => c.id === openId);

  return (
    <div>
      <PageHeader kicker="Courses" title="Each course, at a glance" />
      {open ? (
        <CourseDetail input={input} schedule={schedule} course={open} onClose={() => setOpenId(null)} />
      ) : (
        <CourseCardGrid input={input} schedule={schedule} now={now} onOpen={setOpenId} />
      )}
    </div>
  );
}

/** `/courses`: which course is doing well, which needs the most work, and every deliverable it has
 * across the term, in one place. */
export function Courses() {
  return (
    <PlanGate title="Courses" icon="chart" noPlanText="Add your courses to see each one's workload and standing here." loadingLabel="Loading your courses…">
      {(state) => <CoursesView state={state} />}
    </PlanGate>
  );
}
