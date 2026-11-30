import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, itemLook } from './category';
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
  focusDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  /** The seven days shown, one entry per day, for the daily breakdown and "Next up". */
  days: { date: ISODate; items: WeekItem[] }[];
  monthStart: ISODate;
  onMonthChange: (monthStart: ISODate) => void;
  today: ISODate;
  now: ISODateTime;
  tz: string;
  onOpenDay: (date: ISODate) => void;
  /** Day view: the breakdown and the list describe this one day instead of the whole week. */
  focusDay?: ISODate;
}) {
  const [open, setOpen] = useState(readOpen);
  // The mini month lays out five or six whole weeks of plan: build it only when its inputs change
  // (this panel re-renders with every change on the week screen), and not at all while folded away.
  const monthDaysShown = useMemo(() => (open ? monthDays(input, schedule, monthStart, tz) : []), [open, input, schedule, monthStart, tz]);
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
  const items = focusDay ? (days.find((d) => d.date === focusDay)?.items ?? []) : days.flatMap((d) => d.items);
  const totals = categoryHours(items);
  const kinds = CATEGORIES.filter((c) => totals[c] > 0);
  const most = Math.max(1, ...kinds.map((c) => totals[c]));
  // Week: what's still ahead, soonest first. Day: the whole day, in order (past items shown done).
  // Protected time isn't something to "come up".
  const upcoming = items
    .filter((i) => i.kind !== 'protected' && (focusDay || Date.parse(i.end) > Date.parse(now)))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const heading = 'text-[11px] font-bold tracking-wide text-ink-muted uppercase';
  const iconButton = 'grid size-6 place-items-center rounded-full text-ink-soft transition-colors hover:bg-paper-sunk hover:text-ink';

  return (
    // Stretches to the bottom of the week grid beside it; the "Coming up" list takes the extra room.
    // The card is absolutely placed inside it, so the grid alone sets the row's height and a long
    // list can never make the panel taller than the calendar.
    <aside className="relative hidden w-56 shrink-0 self-stretch lg:block">
      <div className="absolute inset-0 flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
        <section className="p-3">
          <div className="mb-2 flex items-center">
            <p className="mr-auto font-display text-sm font-bold text-ink">{month.toFormat('LLLL yyyy')}</p>
            <button type="button" aria-label="Previous month" onClick={() => onMonthChange(month.minus({ months: 1 }).toISODate() as ISODate)} className={iconButton}>
              <Icon name="chevron-right" size={14} className="rotate-180" />
            </button>
            <button type="button" aria-label="Next month" onClick={() => onMonthChange(month.plus({ months: 1 }).toISODate() as ISODate)} className={iconButton}>
              <Icon name="chevron-right" size={14} />
            </button>
            <button type="button" aria-label="Hide calendar panel" title="Hide calendar panel" onClick={() => toggle(false)} className={`${iconButton} ml-1`}>
              <Icon name="x" size={13} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {DAY_LETTERS.map((d, i) => (
              <span key={i} className="pb-1 text-[10px] font-bold text-ink-muted">
                {d}
              </span>
            ))}
            {monthDaysShown.map((day) => {
              const isToday = day.date === today;
              const inWeek = days.some((d) => d.date === day.date);
              // The shaded stretch can run over two rows: round it off at each row's ends too.
              const weekday = DateTime.fromISO(day.date, { zone: tz }).weekday;
              const opens = day.date === days[0].date || weekday === 1;
              const closes = day.date === days[days.length - 1].date || weekday === 7;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => onOpenDay(day.date)}
                  className={`nums flex aspect-square w-full items-center justify-center text-[11px] font-semibold transition-colors ${
                    isToday
                      ? 'rounded-full bg-brand-700 font-extrabold text-white'
                      : inWeek
                        ? `bg-brand-50 text-brand-900 ${opens ? 'rounded-l-full' : ''} ${closes ? 'rounded-r-full' : ''}`
                        : day.inMonth
                          ? 'rounded-full text-ink hover:bg-paper-sunk'
                          : 'rounded-full text-ink-muted/50 hover:bg-paper-sunk'
                  }`}
                >
                  {DateTime.fromISO(day.date, { zone: tz }).day}
                </button>
              );
            })}
          </div>
        </section>

        <section className="p-3">
          <p className={heading}>{focusDay ? 'This day' : 'Time breakdown'}</p>
          {kinds.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-ink-muted">A quiet week.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {kinds.map((c) => (
                <li key={c}>
                  <div className="mb-1 flex items-baseline justify-between text-[12px]">
                    <span className="font-semibold text-ink-soft">{c === 'personal' ? 'Protected' : CATEGORY[c].label}</span>
                    <span className="nums font-bold text-ink">{Math.round(totals[c])} h</span>
                  </div>
                  <div className={`h-2 overflow-hidden rounded-full ${CATEGORY[c].block}`}>
                    <div className={`h-full rounded-full ${CATEGORY[c].accent}`} style={{ width: `${(totals[c] / most) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex min-h-0 flex-1 flex-col p-3">
          <p className={heading}>{focusDay ? 'Schedule' : 'Coming up'}</p>
          {upcoming.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-ink-muted">{focusDay ? 'A free day.' : 'Nothing coming up.'}</p>
          ) : (
            // Fills whatever height is left; whatever runs past the bottom fades out rather than being
            // cut through mid-card.
            <ul className="mt-2 min-h-0 flex-1 space-y-2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_82%,transparent)]">
              {upcoming.map((item) => {
                const start = DateTime.fromISO(item.start, { zone: tz });
                const day = start.toISODate() === today ? 'Today' : start.toFormat('ccc');
                return (
                  <li key={item.id} className={Date.parse(item.end) <= Date.parse(now) ? 'opacity-50' : ''}>
                    <button
                      type="button"
                      onClick={() => onOpenDay(start.toISODate() as ISODate)}
                      // A small copy of the calendar card itself: same fill, left bar and coloured text.
                      className={`block w-full rounded-[3px] border-l-[3px] px-2 py-1 text-left transition-[filter] hover:brightness-[0.97] ${itemLook(item, input.courses).block}`}
                    >
                      <span className="block min-w-0">
                        <span className="nums block text-[11px] font-medium">
                          {focusDay ? '' : `${day} · `}
                          {formatTimeRange(item.start, item.end, tz)}
                        </span>
                        <span className="block truncate text-[12px] font-semibold">{itemLabel(item, input.courses).title}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
