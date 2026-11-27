import { formatTime } from '../../lib/format';
import type { Course } from '../../types';
import { Icon } from '../ui';
import { dayWord, dueName, thingCount, type DueDay } from './dueGroups';

/** Strongest colour for today, softer for tomorrow, softest for the day after. */
const TONE = [
  'bg-due-now text-due-now-ink',
  'bg-due-next text-due-next-ink',
  'bg-due-soon text-due-soon-ink ring-1 ring-inset ring-highlight',
];
/** The icon's circle: white on red, the banner's indigo on yellow. */
const BADGE = ['bg-white text-ink', 'bg-brand-700 text-white', 'bg-brand-700 text-white'];
const SHOWN = 4;

/** The one tile that asks for attention: the closest day's deadlines, each by name, on its warning colour. */
export function DueAlertTile({ day, courses, tz }: { day: DueDay; courses: Course[]; tz: string }) {
  const hidden = day.items.length - SHOWN;
  return (
    <li data-days-left={day.daysLeft} className={`relative col-span-full overflow-hidden rounded-card p-4 shadow-float ${TONE[day.daysLeft]}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute -top-14 -right-8 size-36 rounded-full ${day.daysLeft === 0 ? 'bg-white/15' : 'bg-white/35'}`} />
      <p className="relative flex flex-wrap items-center gap-2.5">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${BADGE[day.daysLeft]}`}>
          <Icon name={day.daysLeft === 0 ? 'alert' : 'bell'} size={20} />
        </span>
        <span className="font-display text-[28px] leading-none font-extrabold tracking-[-0.03em]">{dayWord(day.daysLeft)}</span>
        <span className="nums ml-auto rounded-full bg-white px-3 py-1 text-sm font-bold whitespace-nowrap text-ink">{thingCount(day.items.length)} due</span>
      </p>
      <ul className="relative mt-3">
        {day.items.slice(0, SHOWN).map((d) => {
          const { course, title } = dueName(d, courses);
          return (
            <li key={d.key} className="flex items-center justify-between gap-3 border-t border-current/25 py-2 last:pb-0">
              <span className="min-w-0">
                <span className="block truncate text-[17px] leading-snug font-bold">{title}</span>
                <span className="block text-[13px] font-medium">{course?.code ?? 'Application'}</span>
              </span>
              <span className="nums shrink-0 text-sm font-bold">{formatTime(d.due, tz)}</span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? <p className="relative mt-2 text-sm font-semibold">and {hidden} more</p> : null}
    </li>
  );
}
