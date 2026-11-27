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
const SHOWN = 1;

/** The one tile that asks for attention: the closest day's deadlines, each by name, on its warning colour. */
export function DueAlertTile({ day, courses, tz, wide = false }: { day: DueDay; courses: Course[]; tz: string; wide?: boolean }) {
  const hidden = day.items.length - SHOWN;
  return (
    <li data-days-left={day.daysLeft} className={`relative flex h-[132px] min-w-0 flex-col overflow-hidden rounded-card p-3.5 shadow-card ${TONE[day.daysLeft]} ${wide ? 'col-span-full sm:col-span-1' : ''}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute -top-10 -right-8 size-24 rounded-full ${day.daysLeft === 0 ? 'bg-white/15' : 'bg-white/35'}`} />
      <p className="relative flex items-center gap-2">
        <span className={`grid size-7 shrink-0 place-items-center rounded-full ${BADGE[day.daysLeft]}`}>
          <Icon name={day.daysLeft === 0 ? 'alert' : 'bell'} size={15} />
        </span>
        <span className="font-display text-lg leading-none font-extrabold">{dayWord(day.daysLeft)}</span>
        <span className="sr-only">: {thingCount(day.items.length)} due</span>
      </p>
      <ul className="relative mt-2">
        {day.items.slice(0, SHOWN).map((d) => {
          const { course, title } = dueName(d, courses);
          return (
            <li key={d.key} className="flex flex-col">
              <span className="line-clamp-2 text-[15px] leading-snug font-bold">{title}</span>
              <span className="nums text-[13px] font-medium">
                {course?.code ?? 'Application'} · {formatTime(d.due, tz)}
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? <p className="relative mt-auto text-xs font-bold">+{hidden} more</p> : null}
    </li>
  );
}
