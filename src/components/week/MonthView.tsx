import { DateTime } from 'luxon';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { CATEGORY } from './category';
import { dayLoad, monthDays } from './monthModel';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A read-only month calendar: each day as a compact cell with coloured dots for what's on it (never
 * full block text, which would be unreadable at this scale) and a thin load tint. No drag here —
 * dragging in a cell this small isn't a usable gesture — click a day to jump into Week on it.
 */
export function MonthView({
  input,
  schedule,
  monthStart,
  today,
  tz,
  onOpenDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  monthStart: ISODate;
  today: ISODate;
  tz: string;
  onOpenDay: (date: ISODate) => void;
}) {
  const days = monthDays(input, schedule, monthStart, tz);
  return (
    <div className="rounded-card border border-line bg-paper-raised p-2 shadow-card">
      <div aria-hidden="true" className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold tracking-wide text-ink-muted uppercase">
        {DAY_NAMES.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1.5">
        {days.map((day) => {
          const load = dayLoad(day.items);
          const isToday = day.date === today;
          return (
            <li key={day.date}>
              <button
                type="button"
                onClick={() => onOpenDay(day.date)}
                aria-label={`${DateTime.fromISO(day.date, { zone: tz }).toFormat('cccc, LLLL d')}${day.items.length ? `, ${day.items.length} things planned` : ', free'}`}
                className={`flex h-16 w-full flex-col items-center gap-1 rounded-[10px] border pt-1.5 text-left transition-colors lg:h-20 lg:items-stretch lg:px-1.5 ${
                  isToday
                    ? 'border-2 border-today bg-highlight-soft'
                    : day.inMonth
                      ? 'border-line bg-paper-raised hover:border-brand-300 hover:shadow-card'
                      : 'border-transparent bg-paper-sunk/40 opacity-60 hover:opacity-100'
                }`}
              >
                <span
                  className={`nums inline-flex h-6 min-w-6 shrink-0 items-center justify-center self-center rounded-full px-1 text-[13px] leading-none font-bold whitespace-nowrap lg:self-start ${
                    isToday ? 'bg-today font-extrabold text-ink' : day.inMonth ? 'text-ink' : 'text-ink-muted'
                  }`}
                >
                  {DateTime.fromISO(day.date, { zone: tz }).day}
                </span>
                {day.categories.length > 0 ? (
                  <span aria-hidden="true" className="flex flex-wrap items-center justify-center gap-0.5 lg:justify-start">
                    {day.categories.slice(0, 5).map((c) => (
                      <span key={c} className={`size-1.5 shrink-0 rounded-full ${CATEGORY[c].solid}`} />
                    ))}
                  </span>
                ) : null}
                {load > 0 ? (
                  <span aria-hidden="true" className="mt-auto hidden h-1 w-full overflow-hidden rounded-full bg-paper-sunk lg:block">
                    <span className={`block h-full rounded-full ${load > 0.85 ? 'bg-over' : 'bg-brand-600'}`} style={{ width: `${Math.round(load * 100)}%` }} />
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
