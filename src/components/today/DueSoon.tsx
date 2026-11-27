import { courseColor } from '../../lib/courseColor';
import { formatDate, formatTime } from '../../lib/format';
import type { Course, ISODate, PlannerInput } from '../../types';
import { DOT } from './courseDot';
import { dueWithin } from './todayModel';

const DAYS_AHEAD = 14;
const SHOWN = 4;

/** "Today" / "Tomorrow" get a warm pill; the rest just show the number of days. */
function urgentWord(daysLeft: number): string | null {
  if (daysLeft === 0) return 'Today';
  return daysLeft === 1 ? 'Tomorrow' : null;
}

/**
 * The next few deadlines as countdown tiles: a big "8 days" reads faster than a date. The course is a
 * small dot and a code under the title; only the closest deadlines get the warm urgency colour.
 */
export function DueSoon({
  input,
  today,
  tz,
  from = 0,
  title: heading = 'Due soon',
}: {
  input: PlannerInput;
  today: ISODate;
  tz: string;
  /** Skip anything due in fewer than this many days (1 leaves today's out). */
  from?: number;
  title?: string;
}) {
  const items = dueWithin(input, today, DAYS_AHEAD)
    .filter((d) => d.daysLeft >= from)
    .slice(0, SHOWN);
  if (items.length === 0) return null;
  const courseOf = (key: string): Course | undefined =>
    input.courses.find((c) => key.startsWith('d:') && c.deliverables.some((x) => `d:${x.id}` === key));
  return (
    <section aria-labelledby="due-soon-title" className="mb-6">
      <h3 id="due-soon-title" className="meta mb-2 text-ink-muted">{heading}</h3>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {items.map((d) => {
          const course = courseOf(d.key);
          const title = course && d.title.startsWith(`${course.code} `) ? d.title.slice(course.code.length + 1) : d.title;
          const urgent = urgentWord(d.daysLeft);
          return (
            <li key={d.key} className="relative flex min-w-0 flex-col rounded-card bg-paper-sunk p-3">
              <span aria-hidden="true" className={`absolute top-3.5 right-3.5 h-2.5 w-2.5 rounded-full ${course ? DOT[courseColor(course.id, input.courses)] : 'bg-ink-muted'}`} />
              {urgent ? (
                <span className="self-start rounded-full bg-urgent px-2.5 py-1 text-sm font-bold text-urgent-ink">{urgent}</span>
              ) : (
                <span className="nums flex items-baseline gap-1">
                  <span className="font-display text-[30px] leading-none font-extrabold tracking-[-0.04em] text-ink">{d.daysLeft}</span>
                  <span className="text-sm font-semibold text-ink-muted">days</span>
                </span>
              )}
              <span className="mt-2.5 line-clamp-2 leading-snug font-semibold text-ink">{title}</span>
              <span className="nums mt-0.5 text-[13px] text-ink-muted">
                {course ? `${course.code} · ` : ''}
                {urgent ? formatTime(d.due, tz) : formatDate(d.due, tz)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
