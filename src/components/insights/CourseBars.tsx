import type { CourseSlip } from './insightsModel';

/** How each course's checked-in sessions went, weakest first, so what's lacking stands out. */
export function CourseBars({ courses, weakest }: { courses: CourseSlip[]; weakest?: string }) {
  return (
    <ul className="space-y-2">
      {courses.map(({ course, rate }) => (
        <li key={course.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.75rem] items-center gap-2">
          <span className={`truncate text-[13px] font-bold ${course.id === weakest ? 'text-brand-800' : 'text-ink'}`}>{course.code}</span>
          <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-paper-sunk">
            <span className={`block h-full rounded-full ${course.id === weakest ? 'bg-brand-300' : 'bg-brand-700'}`} style={{ width: `${rate * 100}%` }} />
          </span>
          <span className="nums text-right text-[13px] font-semibold text-ink-soft">{Math.round(rate * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}
