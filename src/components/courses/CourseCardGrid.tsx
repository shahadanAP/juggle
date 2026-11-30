import { groupOf } from '../../logic/methods';
import { gradeOutlook } from '../../logic/gradePlan';
import { projectByCourse } from '../../logic/semesterStats';
import { formatPercent } from '../../lib/format';
import type { Course, PlannerInput, ScheduleResult } from '../../types';
import { EmptyState } from '../ui';
import { spotKey } from '../rescue/spotKeys';

/** Hours already done, by course, from the schedule's own blocks — never a guess. */
function doneHoursByCourse(input: PlannerInput, schedule: ScheduleResult | null): Map<string, number> {
  const done = new Map<string, number>();
  for (const b of schedule?.blocks ?? []) {
    if (!b.done || b.kind === 'buffer') continue;
    const courseId = groupOf(input, b.taskId);
    const hours = (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000;
    done.set(courseId, (done.get(courseId) ?? 0) + hours);
  }
  return done;
}

/** One course, as a plain card: its code, the average of its marks so far, and how much of its study time is done.
 * Nothing else competes for attention here — the detail view is where the rest lives. */
function Card({ course, average, graded, pct, onOpen }: { course: Course; average: number | null; graded: number; pct: number | null; onOpen: () => void }) {
  return (
    <li data-spot={spotKey('course', course.code)}>
      <button
        type="button"
        onClick={onOpen}
        className="pressable w-full rounded-card border border-line bg-paper-raised p-4 text-left shadow-card transition-colors hover:border-brand-300"
      >
        <h3 className="truncate font-display text-lg leading-tight font-extrabold text-ink">{course.code}</h3>
        <p className="truncate text-xs text-ink-muted">{course.name}</p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-sunk">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, Math.max(average ?? 0, average && average > 0 ? 3 : 0))}%` }} />
          </div>
          <span className="nums shrink-0 text-sm font-bold text-ink">{average === null ? '–' : formatPercent(average / 100)}</span>
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">
          {average === null ? 'No marks yet' : `Average so far, with ${formatPercent(graded)} of the course marked`}
        </p>
        {pct === null ? null : <p className="nums text-[11px] text-ink-muted">{formatPercent(pct)} of study time done</p>}
      </button>
    </li>
  );
}

/** Every course as a plain card: its name, its average so far and how much of its study time is done.
 * Click a card for marks, outlook, and every deliverable this term. */
export function CourseCardGrid({ input, schedule, onOpen }: { input: PlannerInput; schedule: ScheduleResult | null; onOpen: (courseId: string) => void }) {
  if (input.courses.length === 0) {
    return <EmptyState icon="chart" title="No courses yet" description="Add your courses and their graded items to see each one's workload here." />;
  }
  const done = doneHoursByCourse(input, schedule);
  const planned = new Map(projectByCourse(input).map((p) => [p.course.id, p.total]));
  return (
    <ul aria-label="Courses" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {input.courses.map((course) => {
        const total = planned.get(course.id) ?? 0;
        const pct = total > 0 ? Math.min(1, (done.get(course.id) ?? 0) / total) : null;
        // The target only changes what's needed, never the average, so any number does here.
        const { currentPct, gradedWeight, totalWeight } = gradeOutlook(course, input.grades, 0);
        return <Card key={course.id} course={course} average={currentPct} graded={totalWeight > 0 ? gradedWeight / totalWeight : 0} pct={pct} onOpen={() => onOpen(course.id)} />;
      })}
    </ul>
  );
}
