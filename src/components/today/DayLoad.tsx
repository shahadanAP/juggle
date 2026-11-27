import { formatHours, formatTime } from '../../lib/format';
import type { ISODate } from '../../types';
import type { WeekItem } from '../week/weekModel';
import { activityRows, hourlyLoad, LOAD_KINDS, loadTotals } from './dayLoadModel';
import { KIND_BG, KIND_NAME } from './dayLoadStyle';
import { DayRows } from './DayRows';

/**
 * How busy today is and with what: hours booked, a total per kind of time (class, work, study,
 * personal), and each activity by name on a timeline of the day.
 */
export function DayLoad({ items, date, now, tz }: { items: WeekItem[]; date: ISODate; now: string; tz: string }) {
  if (items.length === 0) return null;
  const hours = hourlyLoad(items, date, tz);
  const totals = loadTotals(hours);
  const kinds = LOAD_KINDS.filter((k) => totals[k] > 0);
  const booked = kinds.reduce((sum, k) => sum + totals[k], 0);
  const summary = `Your day: ${formatHours(booked)} booked. ${kinds.map((k) => `${KIND_NAME[k]} ${formatHours(totals[k])}`).join(', ')}.`;
  const t0 = Date.parse(hours[0].start);
  const end = Date.parse(hours[hours.length - 1].end);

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
            <span className={`size-2.5 rounded-[3px] ${KIND_BG[k]}`} />
            {KIND_NAME[k]} <span className="nums font-semibold text-ink">{formatHours(totals[k])}</span>
          </li>
        ))}
      </ul>
      <DayRows rows={activityRows(items)} from={t0} to={end} now={now} tz={tz} label={summary} />
      <p className="nums relative mt-1.5 h-4 text-xs text-ink-muted" aria-hidden="true">
        {hours.map((h, i) =>
          i % 3 === 0 ? (
            // Each tick slides left by its own position, so the first and last stay inside the chart.
            <span
              key={h.start}
              className="absolute whitespace-nowrap"
              style={{ left: `${(i / hours.length) * 100}%`, transform: `translateX(-${(i / hours.length) * 100}%)` }}
            >
              {formatTime(h.start, tz)}
            </span>
          ) : null,
        )}
      </p>
    </section>
  );
}
