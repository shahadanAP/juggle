import { formatHours, formatTimeRange } from '../../lib/format';
import type { ISODate } from '../../types';
import type { WeekItem } from '../week/weekModel';
import { hourlyLoad, LOAD_KINDS, loadTotals, type LoadKind } from './dayLoadModel';

const NAME: Record<LoadKind, string> = { class: 'Class', work: 'Work', study: 'Study', personal: 'Personal' };
const BG: Record<LoadKind, string> = {
  class: 'bg-load-class',
  work: 'bg-load-work',
  study: 'bg-load-study',
  personal: 'bg-load-personal',
};

/**
 * How busy today is, hour by hour: one column per hour, stacked by what the time goes to (class, work,
 * study, personal). A full column is a fully booked hour.
 */
export function DayLoad({ items, date, tz }: { items: WeekItem[]; date: ISODate; tz: string }) {
  if (items.length === 0) return null;
  const hours = hourlyLoad(items, date, tz);
  const totals = loadTotals(hours);
  const kinds = LOAD_KINDS.filter((k) => totals[k] > 0);
  const booked = kinds.reduce((sum, k) => sum + totals[k], 0);
  const summary = `Your day: ${formatHours(booked)} booked. ${kinds.map((k) => `${NAME[k]} ${formatHours(totals[k])}`).join(', ')}.`;

  return (
    <section aria-labelledby="day-load-title" className="mb-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="day-load-title" className="meta text-ink-muted">Your day</h3>
        <p className="nums text-sm text-ink-muted">
          <span className="font-semibold text-ink">{formatHours(booked)}</span> booked
        </p>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-soft" aria-hidden="true">
        {kinds.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-[3px] ${BG[k]}`} />
            {NAME[k]} <span className="nums font-semibold text-ink">{formatHours(totals[k])}</span>
          </li>
        ))}
      </ul>
      <div className="relative mt-3">
        <ol aria-label={summary} className="flex h-24 items-end gap-0.5 border-b border-line-strong">
          {hours.map((h) => {
            const parts = LOAD_KINDS.filter((k) => h.minutes[k] > 0);
            const label = `${formatTimeRange(h.start, h.end, tz)} · ${
              parts.length ? parts.map((k) => `${NAME[k]} ${h.minutes[k]} min`).join(', ') : 'Free'
            }`;
            return (
              <li key={h.start} tabIndex={0} aria-label={label} className="group relative h-full flex-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
                <span className="flex h-full flex-col-reverse gap-0.5 overflow-hidden">
                  {parts.map((k, j) => (
                    <span
                      key={k}
                      className={`${BG[k]} ${j === parts.length - 1 ? 'rounded-t-[4px]' : ''}`}
                      style={{ height: `calc(${(h.minutes[k] / 60) * 100}% - ${j === 0 ? 0 : 2}px)` }}
                    />
                  ))}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
