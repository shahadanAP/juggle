import { DateTime } from 'luxon';
import { formatDate } from '../../lib/format';
import type { ISODate } from '../../types';
import type { DueDetail } from '../today/dueDetails';
import { CATEGORY, categoryOf } from './category';
import { DUE_DOT, nearestTone } from './dueTone';
import { placeDay } from './gridModel';
import type { WeekItem } from './weekModel';

const TONE_WORD = { today: 'due today', tomorrow: 'due tomorrow', later: 'something due', past: 'was due' } as const;

/**
 * Phones: a date strip for the week. Each day shows its weekday, date, a tiny picture of how full it
 * is, and a dot when something is due (coloured by how close it is). Tap a day to see it.
 */
export function DayPicker({
  days,
  range: [first, last],
  tz,
  today,
  chosen,
  due,
  onChoose,
}: {
  days: { date: ISODate; items: WeekItem[] }[];
  range: [number, number];
  tz: string;
  today: ISODate;
  chosen: ISODate;
  due: Map<ISODate, DueDetail[]>;
  onChoose: (date: ISODate) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Week at a glance, choose a day"
      className="sticky top-14 z-20 -mx-4 grid grid-cols-7 gap-1 border-b border-line bg-paper/90 px-3 py-1.5 backdrop-blur-md sm:top-16 lg:hidden"
    >
      {days.map((day) => {
        const on = day.date === chosen;
        const isToday = day.date === today;
        const dt = DateTime.fromISO(day.date, { zone: tz });
        const tone = nearestTone((due.get(day.date) ?? []).map((d) => d.due.due), today, tz);
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={on}
            aria-label={`Show ${formatDate(day.date, tz, { weekday: true })}${isToday ? ', today' : ''}${tone ? `, ${TONE_WORD[tone]}` : ''}`}
            onClick={() => onChoose(day.date)}
            className={`flex flex-col items-center gap-1 rounded-control px-0.5 pt-1 pb-1.5 transition-colors ${on ? 'bg-paper-raised shadow-card' : ''}`}
          >
            <span className={`text-[11px] leading-none font-semibold uppercase ${isToday ? 'text-brand-700' : 'text-ink-muted'}`}>{dt.toFormat('ccccc', { locale: 'en-US' })}</span>
            <span
              className={`nums grid size-8 place-items-center rounded-full font-display text-lg leading-none font-bold ${
                isToday ? 'bg-brand-700 text-white' : on ? 'bg-ink text-paper' : 'text-ink'
              }`}
            >
              {dt.day}
            </span>
            <span aria-hidden="true" className="relative h-7 w-4 overflow-hidden rounded-[4px] bg-paper-sunk">
              {placeDay(day.items, day.date, tz, first, last).map((p) => (
                <span
                  key={p.run.key}
                  className={`absolute inset-x-0 ${CATEGORY[categoryOf(p.item)].solid}`}
                  style={{ top: `${(p.top / (last - first)) * 100}%`, height: `${(p.height / (last - first)) * 100}%` }}
                />
              ))}
            </span>
            <span aria-hidden="true" className={`size-1.5 rounded-full ${tone ? DUE_DOT[tone] : 'bg-transparent'}`} />
          </button>
        );
      })}
    </div>
  );
}
