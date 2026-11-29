import { DateTime } from 'luxon';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { dayLoad, monthDays, yearMonths } from './monthModel';

/**
 * The year at a glance: one small heat-strip per month (how loaded each day roughly is), the
 * least detailed of the four views. Click a month to jump into Month view for it.
 */
export function YearView({
  input,
  schedule,
  year,
  today,
  tz,
  onOpenMonth,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  year: number;
  today: ISODate;
  tz: string;
  onOpenMonth: (monthStart: ISODate) => void;
}) {
  const months = yearMonths(input, year);
  if (months.length === 0) {
    return <p className="text-center text-sm text-ink-muted">Nothing planned in {year}.</p>;
  }
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {months.map((monthStart) => {
        const days = monthDays(input, schedule, monthStart, tz).filter((d) => d.inMonth);
        const isCurrentMonth = DateTime.fromISO(monthStart, { zone: tz }).month === DateTime.fromISO(today, { zone: tz }).month && DateTime.fromISO(monthStart, { zone: tz }).year === DateTime.fromISO(today, { zone: tz }).year;
        return (
          <button
            key={monthStart}
            type="button"
            onClick={() => onOpenMonth(monthStart)}
            className={`rounded-card border p-3 text-left transition-colors hover:border-brand-300 hover:shadow-card ${isCurrentMonth ? 'border-2 border-today bg-highlight-soft' : 'border-line bg-paper-raised'}`}
          >
            <p className="font-display text-sm font-bold text-ink">{DateTime.fromISO(monthStart, { zone: tz }).toFormat('LLLL')}</p>
            <div className="mt-2 grid grid-cols-7 gap-0.5">
              {days.map((day) => {
                const load = dayLoad(day.items);
                const isToday = day.date === today;
                return (
                  <span
                    key={day.date}
                    aria-hidden="true"
                    className={`aspect-square rounded-[2px] ${
                      isToday ? 'ring-1 ring-today' : ''
                    } ${load === 0 ? 'bg-paper-sunk' : load > 0.85 ? 'bg-over' : load > 0.5 ? 'bg-brand-500' : 'bg-brand-200'}`}
                  />
                );
              })}
            </div>
          </button>
        );
      })}
    </div>
  );
}
