import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CourseCardGrid } from '../components/courses/CourseCardGrid';
import { CourseDetail } from '../components/courses/CourseDetail';
import { MarksInsight } from '../components/courses/MarksInsight';
import { D2lMarks } from '../components/grades/D2lMarks';
import { useNow } from '../components/today/useNow';
import { PlanGate } from '../components/pipeline/PlanGate';
import { PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';
import { withScale } from '../logic/gradePlan';
import type { UserState } from '../types';

function CoursesView({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const { updateInput, canUndo } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow();
  const [openId, setOpenId] = useState<string | null>(null);
  const requestedCourse = searchParams.get('course');
  useEffect(() => {
    if (!requestedCourse) return;
    const normalized = requestedCourse.toLowerCase().replace(/[^a-z0-9]/g, '');
    const course = input.courses.find((c) => c.id === requestedCourse || c.code.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized);
    if (course) setOpenId(course.id);
  }, [input.courses, requestedCourse]);
  const open = input.courses.find((c) => c.id === openId);

  return (
    <div>
      <PageHeader kicker="Courses" title="Each course, at a glance" />
      {open ? (
        <CourseDetail
          input={input}
          schedule={schedule}
          course={open}
          onClose={() => {
            setOpenId(null);
            if (requestedCourse) {
              const next = new URLSearchParams(searchParams);
              next.delete('course');
              setSearchParams(next, { replace: true });
            }
          }}
          onSetMark={(deliverableId, score) =>
            updateInput((i) => ({ ...i, grades: [...i.grades.filter((g) => g.deliverableId !== deliverableId), ...(score === null ? [] : [{ deliverableId, scorePct: score }])] }))
          }
          onSetTarget={(letter) => updateInput((i) => withScale(i, open, { target: letter }))}
          onSetScale={(scale) => updateInput((i) => withScale(i, open, { scale }))}
        />
      ) : (
        <div className="space-y-4">
          <D2lMarks input={input} paused={canUndo} />
          <MarksInsight input={input} schedule={schedule} now={now} />
          <CourseCardGrid input={input} schedule={schedule} onOpen={setOpenId} />
        </div>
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
