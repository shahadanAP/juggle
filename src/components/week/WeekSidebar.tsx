import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, categoryOf } from './category';
import { categoryHours } from './gridModel';
import { itemLabel } from './itemStyle';
import { monthDays } from './monthModel';
import type { WeekItem } from './weekModel';

const wholeHours = (h: number) => `${Math.round(h)} h`;
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Beside the week grid: a mini month calendar (prev/next month, jump to any day), what's next
 * today, and a day-by-day time breakdown — one stacked bar per day of the week shown, split by
 * category, so it reads as "how is each day spent" rather than one flattened weekly total. Every
 * number here is real plan data; no attendees, RSVPs or video-call chrome, since Juggle tracks
 * none of that.
 */
export function WeekSidebar({
  input,
  schedule,
  days,
  monthStart,
  onMonthChange,
  today,
  now,
  tz,
  onOpenDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  /** The week shown, one entry per day, for the daily breakdown and "Next up". */
  days: { date: ISODate; items: WeekItem[] }[];
  monthStart: ISODate;
  onMonthChange: (monthStart: ISODate) => void;
  today: ISODate;
  now: ISODateTime;
  tz: string;
  onOpenDay: (date: ISODate) => void;
}) {
  const monthDaysShown = monthDays(input, schedule, monthStart, tz);
  const monthNum = DateTime.fromISO(monthStart, { zone: tz }).month;
  const items = days.flatMap((d) => d.items);
  const dailyTotals = days.map((d) => categoryHours(d.items));
  const weekMax = Math.max(1, ...dailyTotals.map((t) => CATEGORIES.reduce((sum, c) => sum + t[c], 0)));
  const weekKinds = CATEGORIES.filter((c) => dailyTotals.some((t) => t[c] > 0));
  const next = items
    .filter((i) => i.kind !== 'protected' && Date.parse(i.start) >= Date.parse(now) && DateTime.fromISO(i.start, { zone: tz }).toISODate() === today)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  return (
    <aside className="hidden w-72 shrink-0 flex-col gap-3 lg:flex">
      <div className="rounded-card border border-line bg-paper-raised p-3 shadow-card">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-display text-sm font-bold text-ink">{DateTime.fromISO(monthStart, { zone: tz }).toFormat('LLLL yyyy')}</p>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => onMonthChange(DateTime.fromISO(monthStart, { zone: tz }).minus({ months: 1 }).toISODate() as ISODate)}
              className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk"
            >
              <Icon name="chevron-right" size={14} className="rotate-180" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => onMonthChange(DateTime.fromISO(monthStart, { zone: tz }).plus({ months: 1 }).toISODate() as ISODate)}
              className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk"
            >
              <Icon name="chevron-right" size={14} />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
          {DAY_LETTERS.map((d, i) => (
            <span key={i} className="text-[11px] font-bold text-ink-muted">
              {d}
            </span>
          ))}
          {monthDaysShown.map((day) => {
            const isToday = day.date === today;
            const inMonth = DateTime.fromISO(day.date, { zone: tz }).month === monthNum;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => onOpenDay(day.date)}
                className={`nums mx-auto flex size-7 items-center justify-center rounded-full text-[12px] font-semibold transition-colors ${
                  isToday ? 'bg-brand-700 font-extrabold text-white' : inMonth ? 'text-ink hover:bg-paper-sunk' : 'text-ink-muted/60 hover:bg-paper-sunk'
                }`}
              >
                {DateTime.fromISO(day.date, { zone: tz }).day}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-card border border-line bg-paper-raised p-3 shadow-card">
        <p className="meta mb-2 text-ink-muted">Next up</p>
        {next ? (
          <div className="flex items-start gap-2">
            <span aria-hidden="true" className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${CATEGORY[categoryOf(next)].solid} text-white`}>
              <Icon name={CATEGORY[categoryOf(next)].icon} size={12} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">{itemLabel(next, input.courses).title}</p>
              <p className="nums text-[13px] text-ink-soft">{formatTimeRange(next.start, next.end, tz)}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Nothing else today.</p>
        )}
      </div>

      <div className="rounded-card border border-line bg-paper-raised p-3 shadow-card">
        <p className="meta mb-2 text-ink-muted">Daily breakdown</p>
        {weekKinds.length === 0 ? (
          <p className="text-sm text-ink-muted">A quiet week.</p>
        ) : (
          <>
            <ul className="flex h-24 items-end justify-between gap-1.5">
              {days.map((d, i) => {
                const totals = dailyTotals[i];
                const dayTotal = CATEGORIES.reduce((sum, c) => sum + totals[c], 0);
                const isToday = d.date === today;
                return (
                  <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex h-16 w-full items-end overflow-hidden rounded-[4px] bg-paper-sunk">
                      <div className="flex w-full flex-col-reverse" style={{ height: `${(dayTotal / weekMax) * 100}%` }}>
                        {CATEGORIES.filter((c) => totals[c] > 0).map((c) => (
                          <span key={c} className={CATEGORY[c].solid} style={{ height: `${(totals[c] / dayTotal) * 100}%` }} />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenDay(d.date)}
                      className={`nums text-[11px] font-bold ${isToday ? 'text-brand-700' : 'text-ink-muted'}`}
                    >
                      {DateTime.fromISO(d.date, { zone: tz }).toFormat('ccccc')}
                    </button>
                  </li>
                );
              })}
            </ul>
            <ul className="mt-2 space-y-1 border-t border-line pt-2">
              {weekKinds.map((c) => (
                <li key={c} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-ink-soft">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-[2px] ${CATEGORY[c].solid}`} />
                    {CATEGORY[c].label}
                  </span>
                  <span className="nums font-semibold text-ink">{wholeHours(dailyTotals.reduce((sum, t) => sum + t[c], 0))}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
}
