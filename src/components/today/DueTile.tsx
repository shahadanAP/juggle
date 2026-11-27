import { courseColor } from '../../lib/courseColor';
import { formatDate } from '../../lib/format';
import type { Course } from '../../types';
import { DOT } from './courseDot';
import { dayWord, dueName, thingCount, type DueDay } from './dueGroups';

const SHOWN = 1;

/** A calm tile for one later day: how far off it is, how many things, and their names. */
export function DueTile({ day, courses, tz, wide = false }: { day: DueDay; courses: Course[]; tz: string; wide?: boolean }) {
  const hidden = day.items.length - SHOWN;
  const firstCode = dueName(day.items[0], courses).course?.code ?? 'Application';
  return (
    <li className={`flex h-[132px] min-w-0 flex-col overflow-hidden rounded-card border border-line bg-paper-raised p-3.5 ${wide ? 'col-span-full sm:col-span-1' : ''}`}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        {day.daysLeft <= 1 ? (
          <span className="font-display text-lg font-extrabold text-ink">{dayWord(day.daysLeft)}</span>
        ) : (
          <span className="nums flex items-baseline gap-1">
            <span className="font-display text-[30px] leading-none font-extrabold tracking-[-0.04em] text-ink">{day.daysLeft}</span>
            <span className="text-sm font-semibold text-ink-muted">days</span>
          </span>
        )}
        {day.items.length > 1 ? <span className="nums rounded-full bg-paper-sunk px-2 py-0.5 text-xs font-bold whitespace-nowrap text-ink">{thingCount(day.items.length)}</span> : null}
      </p>
      <ul className="mt-2">
        {day.items.slice(0, SHOWN).map((d) => {
          const { course, title } = dueName(d, courses);
          return (
            <li key={d.key} className="flex gap-2">
              <span aria-hidden="true" className={`mt-[7px] size-2 shrink-0 rounded-full ${course ? DOT[courseColor(course.id, courses)] : 'bg-ink-muted'}`} />
              <span className="min-w-0">
                <span className="line-clamp-2 text-[15px] leading-snug font-semibold text-ink">{title}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="nums mt-auto flex justify-between gap-2 pt-1 text-xs text-ink-muted">
        <span className="truncate">
          {firstCode} · {formatDate(day.items[0].due, tz)}
        </span>
        {hidden > 0 ? <span className="font-semibold text-ink-soft">+{hidden} more</span> : null}
      </p>
    </li>
  );
}
