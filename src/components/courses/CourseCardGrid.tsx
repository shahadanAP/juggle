import { groupOf } from '../../logic/methods';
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

/** One course, as a plain card: its code, and how much of its term study time is already behind it.
 * Nothing else competes for attention here — the detail view is where the rest lives. */
function Card({ course, pct, onOpen }: { course: Course; pct: number | null; onOpen: () => void }) {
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
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max((pct ?? 0) * 100, pct && pct > 0 ? 3 : 0)}%` }} />
          </div>
          <span className="nums shrink-0 text-sm font-bold text-ink">{pct === null ? '–' : formatPercent(pct)}</span>
        </div>
        <p className="mt-1 text-[11px] text-ink-muted">of this course&apos;s study time done</p>
      </button>
    </li>
  );
}

/** Every course as a plain card: just its name and how much of its term study time is behind it.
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
        return <Card key={course.id} course={course} pct={pct} onOpen={() => onOpen(course.id)} />;
      })}
    </ul>
  );
}
