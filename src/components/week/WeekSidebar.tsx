import { useState } from 'react';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, categoryOf } from './category';
import { categoryHours } from './gridModel';
import { itemLabel } from './itemStyle';
import { monthDays } from './monthModel';
import type { WeekItem } from './weekModel';

// monthDays lays weeks out Monday first, so the letters must too.
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const STORE_KEY = 'juggle.week.panel';

function readOpen(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) !== 'closed';
  } catch {
    return true;
  }
}

/**
 * One slim card beside the week grid: a mini month (jump to any day), what's next today, and a
 * day-by-day bar of how the week is spent. It folds away to a thin rail so the grid can have the
 * full width; the choice is remembered on this device. Every number is real plan data.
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
  const [open, setOpen] = useState(readOpen);
  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(STORE_KEY, next ? 'open' : 'closed');
    } catch {
      // private mode: the choice just isn't remembered
    }
  }

  if (!open) {
    return (
      <aside className="hidden shrink-0 lg:block">
        <button
          type="button"
          onClick={() => toggle(true)}
          aria-label="Show calendar panel"
          title="Show calendar panel"
          className="flex h-24 w-8 flex-col items-center justify-center gap-1.5 rounded-card border border-line bg-paper-raised text-ink-soft shadow-card transition-colors hover:text-brand-700"
        >
          <Icon name="calendar" size={15} />
          <Icon name="chevron-right" size={14} />
        </button>
      </aside>
    );
  }

  const month = DateTime.fromISO(monthStart, { zone: tz });
  const monthDaysShown = monthDays(input, schedule, monthStart, tz);
  const dailyTotals = days.map((d) => categoryHours(d.items));
  const dayTotal = (t: Record<string, number>) => CATEGORIES.reduce((sum, c) => sum + t[c], 0);
  const weekMax = Math.max(1, ...dailyTotals.map(dayTotal));
  const next = days
    .flatMap((d) => d.items)
    .filter((i) => i.kind !== 'protected' && Date.parse(i.start) >= Date.parse(now) && DateTime.fromISO(i.start, { zone: tz }).toISODate() === today)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

  return (
    <aside className="sticky top-4 hidden w-52 shrink-0 lg:block">
      <div className="rounded-card border border-line bg-paper-raised p-2.5 shadow-card">
        <div className="mb-1 flex items-center gap-0.5">
          <p className="mr-auto pl-0.5 font-display text-[13px] font-bold text-ink">{month.toFormat('LLL yyyy')}</p>
          <button type="button" aria-label="Previous month" onClick={() => onMonthChange(month.minus({ months: 1 }).toISODate() as ISODate)} className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk">
            <Icon name="chevron-right" size={13} className="rotate-180" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => onMonthChange(month.plus({ months: 1 }).toISODate() as ISODate)} className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk">
            <Icon name="chevron-right" size={13} />
          </button>
          <button type="button" aria-label="Hide calendar panel" title="Hide calendar panel" onClick={() => toggle(false)} className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk">
            <Icon name="x" size={13} />
          </button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {DAY_LETTERS.map((d, i) => (
            <span key={i} className="py-0.5 text-[10px] font-bold text-ink-muted">
              {d}
            </span>
          ))}
          {monthDaysShown.map((day) => {
            const isToday = day.date === today;
            const inWeek = days.some((d) => d.date === day.date);
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => onOpenDay(day.date)}
                className={`nums mx-auto my-px flex size-6 items-center justify-center rounded-full text-[11px] font-semibold transition-colors ${
                  isToday ? 'bg-brand-700 font-extrabold text-white' : inWeek ? 'bg-brand-100 text-brand-900' : day.inMonth ? 'text-ink hover:bg-paper-sunk' : 'text-ink-muted/60 hover:bg-paper-sunk'
                }`}
              >
                {DateTime.fromISO(day.date, { zone: tz }).day}
              </button>
            );
          })}
        </div>

        <div className="mt-2 border-t border-line pt-2">
          <p className="meta text-ink-muted">Next up</p>
          {next ? (
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px]">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${CATEGORY[categoryOf(next)].solid}`} />
              <span className="truncate font-semibold text-ink">{itemLabel(next, input.courses).title}</span>
              <span className="nums ml-auto shrink-0 text-[11px] text-ink-muted">{formatTimeRange(next.start, next.end, tz).split(/\s*[–-]\s*/)[0]}</span>
            </p>
          ) : (
            <p className="mt-0.5 text-[13px] text-ink-muted">Nothing else today.</p>
          )}
        </div>

        <div className="mt-2 border-t border-line pt-2">
          <p className="meta text-ink-muted">Daily breakdown</p>
          <ul className="mt-1.5 flex items-end justify-between gap-1">
            {days.map((d, i) => {
              const totals = dailyTotals[i];
              const total = dayTotal(totals);
              const kinds = CATEGORIES.filter((c) => totals[c] > 0);
              const name = DateTime.fromISO(d.date, { zone: tz }).toFormat('ccc');
              return (
                <li key={d.date} className="flex flex-1 flex-col items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenDay(d.date)}
                    title={`${name}: ${Math.round(total)} h${kinds.length ? ` (${kinds.map((c) => `${CATEGORY[c].label} ${Math.round(totals[c])} h`).join(', ')})` : ''}`}
                    aria-label={`${name}, ${Math.round(total)} hours booked`}
                    className="flex h-12 w-full items-end overflow-hidden rounded-[3px] bg-paper-sunk"
                  >
                    <span className="flex w-full flex-col-reverse" style={{ height: `${(total / weekMax) * 100}%` }}>
                      {kinds.map((c) => (
                        <span key={c} className={CATEGORY[c].solid} style={{ height: `${(totals[c] / total) * 100}%` }} />
                      ))}
                    </span>
                  </button>
                  <span aria-hidden="true" className={`text-[10px] font-bold ${d.date === today ? 'text-brand-700' : 'text-ink-muted'}`}>
                    {name[0]}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </aside>
  );
}
