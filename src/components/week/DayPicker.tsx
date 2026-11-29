import { DateTime } from 'luxon';
import { formatDate } from '../../lib/format';
import type { ISODate } from '../../types';
import type { DueDetail } from '../today/dueDetails';
import { DUE_DOT, nearestTone } from './dueTone';
import { busyHours } from './gridModel';
import type { WeekItem } from './weekModel';

const TONE_WORD = { now: 'due soon', today: 'due today', tomorrow: 'due tomorrow', later: 'something due', past: 'was due' } as const;

/**
 * Phones: a date strip for the week. Each day shows its weekday, date, a thin bar for how full it is
 * (against the busiest day), and a dot when something is due (coloured by how close it is). Tap a day to see it.
 */
export function DayPicker({
  days,
  tz,
  today,
  chosen,
  due,
  onChoose,
  desktop = false,
}: {
  days: { date: ISODate; items: WeekItem[] }[];
  tz: string;
  today: ISODate;
  chosen: ISODate;
  due: Map<ISODate, DueDetail[]>;
  onChoose: (date: ISODate) => void;
  /** Day view on a wide screen: shown there too, as a card row instead of the phone's sticky bar. */
  desktop?: boolean;
}) {
  const maxBusy = Math.max(0, ...days.map((d) => busyHours(d.items)));
  return (
    <div
      role="group"
      aria-label="Week at a glance, choose a day"
      className={
        desktop
          ? 'sticky top-14 z-20 -mx-4 grid grid-cols-7 gap-1 border-b border-line bg-paper/90 px-3 py-1.5 backdrop-blur-md sm:top-16 lg:static lg:mx-0 lg:gap-1.5 lg:rounded-card lg:border lg:bg-paper-raised lg:p-1.5 lg:shadow-card lg:backdrop-blur-none'
          : 'sticky top-14 z-20 -mx-4 grid grid-cols-7 gap-1 border-b border-line bg-paper/90 px-3 py-1.5 backdrop-blur-md sm:top-16 lg:hidden'
      }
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
            className={`flex flex-col items-center gap-1 rounded-control px-0.5 pt-1 pb-1.5 transition-colors ${on ? 'bg-paper-raised shadow-card lg:bg-brand-50 lg:shadow-none lg:ring-1 lg:ring-brand-200' : 'lg:hover:bg-paper-sunk'}`}
          >
            <span className={`text-[11px] leading-none font-semibold uppercase ${isToday ? 'text-brand-700' : 'text-ink-muted'}`}>{dt.toFormat('ccccc', { locale: 'en-US' })}</span>
            <span
              className={`nums grid size-8 place-items-center rounded-full font-display text-lg leading-none font-bold ${
                isToday ? 'bg-brand-700 text-white' : on ? 'bg-ink text-paper' : 'text-ink'
              }`}
            >
              {dt.day}
            </span>
            <span aria-hidden="true" className="h-[3px] w-6 overflow-hidden rounded-full bg-paper-sunk">
              <span className="block h-full rounded-full bg-ink-soft" style={{ width: `${maxBusy ? (busyHours(day.items) / maxBusy) * 100 : 0}%` }} />
            </span>
            <span aria-hidden="true" className={`size-1.5 rounded-full ${tone ? DUE_DOT[tone] : 'bg-transparent'}`} />
          </button>
        );
      })}
    </div>
  );
}
