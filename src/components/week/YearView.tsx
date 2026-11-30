import { useMemo } from 'react';
import { DateTime } from 'luxon';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { busyLevel, monthDays, monthSummary, yearMonths } from './monthModel';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** One hue, light to dark, for how full a day is (0 = free … 4 = 8 h or more). */
const LEVEL = ['bg-paper-sunk text-ink-muted', 'bg-brand-100 text-brand-900', 'bg-brand-200 text-brand-900', 'bg-brand-500 text-white', 'bg-brand-800 text-white'];
const LEVEL_WORDS = ['Free', 'Under 2 h', '2–5 h', '5–8 h', '8 h or more'];
const hours = (h: number) => `${Math.round(h)} h`;

/**
 * The term at a glance: each month as a small calendar whose days shade darker the more is booked,
 * with a dot where something is due. Spot the heavy stretches, then open a month or a single day.
 */
export function YearView({
  input,
  schedule,
  year,
  today,
  tz,
  onOpenMonth,
  onOpenDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  year: number;
  today: ISODate;
  tz: string;
  onOpenMonth: (monthStart: ISODate) => void;
  /** A day picked here opens Day view on it. */
  onOpenDay: (date: ISODate) => void;
}) {
  const months = useMemo(
    () =>
      yearMonths(input, year).map((start) => {
        const days = monthDays(input, schedule, start, tz);
        return { start, days, summary: monthSummary(days) };
      }),
    [input, schedule, year, tz],
  );
  if (months.length === 0) {
    return <p className="rounded-card border border-line bg-paper-raised p-6 text-center text-sm text-ink-muted shadow-card">Nothing planned in {year}.</p>;
  }
  const total = months.reduce((sum, m) => sum + m.summary.busy, 0);
  const due = months.reduce((sum, m) => sum + m.summary.due, 0);
  const busiest = months.reduce((best, m) => (m.summary.busy > best.summary.busy ? m : best), months[0]);
  const thisMonth = DateTime.fromISO(today, { zone: tz }).startOf('month').toISODate();

  return (
    <div className="space-y-3 lg:rounded-[20px] lg:bg-tray lg:p-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1">
        <Stat label="Booked this term" value={hours(total)} />
        <Stat label="Deadlines" value={String(due)} />
        <Stat label="Busiest month" value={DateTime.fromISO(busiest.start, { zone: tz }).toFormat('LLLL')} />
        <div className="ml-auto flex items-center gap-3 text-[11px] font-semibold text-ink-muted">
          <span className="flex items-center gap-1">
            Free
            {LEVEL.map((cls, i) => (
              <span key={i} title={LEVEL_WORDS[i]} className={`size-3 rounded-[3px] ${cls.split(' ')[0]}`} />
            ))}
            Full
          </span>
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-load-due" /> Something due
          </span>
        </div>
      </div>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
        {months.map(({ start, days, summary }) => {
          const month = DateTime.fromISO(start, { zone: tz });
          const current = start === thisMonth;
          return (
            <section key={start} aria-label={month.toFormat('LLLL yyyy')} className={`rounded-card border p-3 transition-shadow ${current ? 'relative border-brand-500 bg-[linear-gradient(180deg,var(--color-brand-50)_0%,var(--color-paper-raised)_60%)] shadow-[0_0_0_3px_var(--color-brand-100),0_16px_32px_-18px_var(--color-brand-700)]' : 'border-line bg-paper-raised shadow-card hover:shadow-[0_10px_24px_-16px_rgb(15_16_19/0.3)]'}`}>
              <header className="mb-2.5 flex items-start justify-between gap-2">
                <button type="button" onClick={() => onOpenMonth(start)} className="group flex items-center gap-1 text-left">
                  <span className="font-display text-[15px] font-bold text-ink group-hover:text-brand-700">{month.toFormat('LLLL')}</span>
                  {current ? <span className="rounded-full bg-brand-700 px-2 py-px text-[10px] font-bold tracking-wide text-white uppercase">This month</span> : null}
                  <Icon name="chevron-right" size={14} className="text-ink-muted opacity-0 transition-opacity group-hover:opacity-100" />
                </button>
                <p className="nums shrink-0 pt-0.5 text-right text-[12px] whitespace-nowrap text-ink-muted" title={`${hours(summary.busy)} booked${summary.due ? `, ${summary.due} due` : ''}`}>
                  <span className="font-semibold text-ink">{hours(summary.busy)}</span>
                  {summary.due ? <> · <span className="font-semibold text-ink">{summary.due}</span> due</> : ' booked'}
                </p>
              </header>
              <div className="grid grid-cols-7 gap-[3px] text-center">
                {LETTERS.map((l, i) => (
                  <span key={i} className={`pb-0.5 text-[10px] font-bold ${i >= 5 ? 'text-ink-muted/70' : 'text-ink-muted'}`}>
                    {l}
                  </span>
                ))}
                {days.map((d) => {
                  // Days from the weeks either side keep the grid aligned but stay blank.
                  if (!d.inMonth) return <span key={d.date} aria-hidden="true" />;
                  const level = busyLevel(d.busy);
                  const isToday = d.date === today;
                  const label = `${DateTime.fromISO(d.date, { zone: tz }).toFormat('cccc, LLL d')}: ${d.busy ? `${hours(d.busy)} booked` : 'free'}${d.due.length ? `, ${d.due.length} due` : ''}`;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => onOpenDay(d.date)}
                      title={label}
                      aria-label={label}
                      className={`nums relative flex aspect-square items-center justify-center rounded-[4px] text-[10.5px] font-semibold transition-transform hover:scale-110 ${LEVEL[level]} ${isToday ? 'ring-2 ring-ink ring-offset-1 ring-offset-paper-raised' : ''}`}
                    >
                      {DateTime.fromISO(d.date, { zone: tz }).day}
                      {d.due.length ? <span aria-hidden="true" className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-load-due ring-1 ring-paper-raised" /> : null}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 text-[11px] text-ink-muted">
                {summary.peak ? (
                  <>
                    Fullest day: <span className="font-semibold text-ink-soft">{DateTime.fromISO(summary.peak.date, { zone: tz }).toFormat('ccc LLL d')}</span> · {hours(summary.peak.busy)}
                  </>
                ) : (
                  'Nothing booked yet.'
                )}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <p className="leading-tight">
      <span className="block text-[11px] font-bold tracking-wide text-ink-muted uppercase">{label}</span>
      <span className="nums font-display text-lg font-bold text-ink">{value}</span>
    </p>
  );
}
