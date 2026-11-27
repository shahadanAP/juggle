import { formatDate } from '../../lib/format';
import type { ISODate } from '../../types';
import { CATEGORY, categoryOf } from './category';
import { placeDay } from './gridModel';
import type { WeekItem } from './weekModel';

/** Phones: the whole week as seven small colour columns; tap one to see that day's timetable. */
export function DayPicker({
  days,
  range: [first, last],
  tz,
  today,
  chosen,
  dueDays,
  onChoose,
}: {
  days: { date: ISODate; items: WeekItem[] }[];
  range: [number, number];
  tz: string;
  today: ISODate;
  chosen: ISODate;
  dueDays: Set<ISODate>;
  onChoose: (date: ISODate) => void;
}) {
  return (
    <div role="group" aria-label="Week at a glance, choose a day" className="grid grid-cols-7 gap-1 lg:hidden">
      {days.map((day) => {
        const on = day.date === chosen;
        const label = formatDate(day.date, tz, { weekday: true });
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={on}
            aria-label={`Show ${label}${dueDays.has(day.date) ? ', something due' : ''}`}
            onClick={() => onChoose(day.date)}
            className={`flex flex-col items-center gap-1 rounded-control border px-0.5 pt-1.5 pb-1 transition-colors ${on ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700' : 'border-line bg-paper-raised'}`}
          >
            <span className={`text-[11px] leading-none font-bold ${day.date === today ? 'text-brand-800' : 'text-ink-soft'}`}>{label.slice(0, 2)}</span>
            <span aria-hidden="true" className="relative h-20 w-full overflow-hidden rounded-[6px] bg-paper-sunk">
              {placeDay(day.items, day.date, tz, first, last).map((p) => (
                <span
                  key={p.item.id}
                  className={`absolute rounded-[2px] ${CATEGORY[categoryOf(p.item)].solid}`}
                  style={{ top: `${(p.top / (last - first)) * 100}%`, height: `${(p.height / (last - first)) * 100}%`, left: `${(p.lane / p.lanes) * 100}%`, width: `${100 / p.lanes}%` }}
                />
              ))}
            </span>
            <span aria-hidden="true" className={`size-1.5 rounded-full ${dueDays.has(day.date) ? 'bg-over' : 'bg-transparent'}`} />
          </button>
        );
      })}
    </div>
  );
}
