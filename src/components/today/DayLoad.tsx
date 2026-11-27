import { formatHours, formatTime, formatTimeRange } from '../../lib/format';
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
 * study, personal). A full column is a fully booked hour. Hover or focus a column for its numbers.
 */
export function DayLoad({ items, date, now, tz }: { items: WeekItem[]; date: ISODate; now: string; tz: string }) {
  if (items.length === 0) return null;
  const hours = hourlyLoad(items, date, tz);
  const totals = loadTotals(hours);
  const kinds = LOAD_KINDS.filter((k) => totals[k] > 0);
  const booked = kinds.reduce((sum, k) => sum + totals[k], 0);
  const summary = `Your day: ${formatHours(booked)} booked. ${kinds.map((k) => `${NAME[k]} ${formatHours(totals[k])}`).join(', ')}.`;
  const t0 = Date.parse(hours[0].start);
  const span = Date.parse(hours[hours.length - 1].end) - t0;
  const nowAt = ((Date.parse(now) - t0) / span) * 100;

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
          {hours.map((h, i) => {
            const parts = LOAD_KINDS.filter((k) => h.minutes[k] > 0);
            const label = `${formatTimeRange(h.start, h.end, tz)} · ${
              parts.length ? parts.map((k) => `${NAME[k]} ${h.minutes[k]} min`).join(', ') : 'Free'
            }`;
            const edge = i < 3 ? 'left-0' : i > hours.length - 4 ? 'right-0' : 'left-1/2 -translate-x-1/2';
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
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1.5 hidden rounded-lg bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus-visible:block ${edge}`}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
        {nowAt > 0 && nowAt < 100 ? (
          <span aria-hidden="true" className="pointer-events-none absolute -top-1 bottom-0 w-0.5 rounded-full bg-ink" style={{ left: `${nowAt}%` }} />
        ) : null}
      </div>
      <p className="nums mt-1.5 flex gap-0.5 text-xs text-ink-muted" aria-hidden="true">
        {hours.map((h, i) => (
          <span key={h.start} className="flex-1 whitespace-nowrap">
            {i % 3 === 0 ? formatTime(h.start, tz) : ''}
          </span>
        ))}
      </p>
    </section>
  );
}
