import { forwardRef, useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../ui';
import { formatDate, formatHours, formatPercent, formatWeekLabel } from '../../lib/format';
import type { ISODate, WeekLoad } from '../../types';
import { LoadBar } from './LoadBar';
import type { WeekTiming } from './radarUtils';

export const EST_EXPLANATION = 'estimated from your usual shifts until the real roster is in';

/** The small "est." tag; its accessible name carries the full explanation. */
export function EstBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border border-dashed border-line-strong px-1.5 text-xs font-bold text-ink-muted ${className}`}
      title={`Estimated: ${EST_EXPLANATION}`}
    >
      est.<span className="sr-only"> ({EST_EXPLANATION})</span>
    </span>
  );
}

export interface WeekRowProps {
  week: WeekLoad;
  timing: WeekTiming;
  tz: string;
  dueByDate: Map<ISODate, string[]>;
  /** Shown for upcoming red weeks with suggestions. */
  fixesOpen: boolean;
  onToggleFixes?: () => void;
  /** Show "Message your manager" (overloaded weeks, when the student has a job). */
  showMessageLink?: boolean;
  /** The expanded fix panel (rendered under the row). */
  fixPanel?: ReactNode;
}

function SameDayFlag({ date, items, tz }: { date: ISODate; items: string[] | undefined; tz: string }) {
  const count = items && items.length >= 2 ? `${items.length} things` : '2 or more things';
  return (
    <li className="flex items-start gap-1.5 text-sm text-ink" title={items?.join(', ')}>
      <span aria-hidden="true">⚡</span>
      <span>
        <span className="sr-only">Same-day deadlines: </span>
        {count} due {formatDate(date, tz)}
        {items && items.length >= 2 ? <span className="sr-only">: {items.join(', ')}</span> : null}
      </span>
    </li>
  );
}

/** One week of the Crunch Radar: label, status, bar, hours, flags, and (red weeks) top items + fixes. */
export const WeekRow = forwardRef<HTMLLIElement, WeekRowProps>(function WeekRow(
  { week, timing, tz, dueByDate, fixesOpen, onToggleFixes, showMessageLink, fixPanel },
  ref,
) {
  const headingId = useId();
  const panelId = useId();
  const isRed = week.status === 'red';
  const past = timing === 'past';
  const current = timing === 'current';

  const tone = current
    ? 'border-brand-700 ring-2 ring-brand-700/15 bg-paper-raised'
    : isRed && !past
      ? 'border-over-line bg-paper-raised'
      : 'border-line bg-paper-raised';

  return (
    <li
      ref={ref}
      aria-labelledby={headingId}
      aria-current={current ? 'date' : undefined}
      data-week={week.weekStart}
      data-timing={timing}
      className={`scroll-mt-24 rounded-2xl border p-4 shadow-[0_1px_0_rgb(29_36_34/0.04)] ${tone} ${past ? 'opacity-65' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          {current ? (
            <p className="mb-0.5 text-xs font-bold text-brand-800">This week</p>
          ) : past ? (
            <p className="mb-0.5 text-xs font-bold text-ink-muted">Past week</p>
          ) : null}
          <h3 id={headingId} className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-ink">
            <span className="nums">{formatWeekLabel(week.weekNumber, week.weekStart)}</span>
            {week.confidence === 'estimated' ? <EstBadge /> : null}
          </h3>
        </div>
        <StatusBadge status={week.status} size="sm" />
      </div>

      <LoadBar load={week.load} status={week.status} className="mt-3 mr-2" />

      <p className="nums mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-soft">
        <span className="font-bold text-ink">{formatPercent(week.load)}</span>
        <span>
          {formatHours(week.demandH)} needed / {formatHours(week.capacityH)} free
        </span>
      </p>

      {week.sameDayFlags.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {week.sameDayFlags.map((d) => (
            <SameDayFlag key={d} date={d} items={dueByDate.get(d)} tz={tz} />
          ))}
        </ul>
      ) : null}

      {week.overWorkCap ? (
        <p className="nums mt-2 text-sm text-tight">
          <Icon name="alert" size={14} className="mr-1 inline -translate-y-px" />
          {formatHours(week.offCampusH)} of off-campus work (limit 24 h)
        </p>
      ) : null}

      {isRed && week.topItems.length > 0 ? (
        <div className="mt-3">
          <p className="text-xs font-bold text-ink-muted">Biggest items this week</p>
          <ul className="mt-1 flex flex-wrap gap-1.5" aria-label={`Biggest items in week ${week.weekNumber}`}>
            {week.topItems.map((item) => (
              <li key={item} className="rounded-lg border border-over-line bg-over-bg px-2 py-0.5 text-sm text-ink">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="-ml-2 flex flex-wrap items-center gap-x-2">
        {onToggleFixes ? (
          <button
            type="button"
            onClick={onToggleFixes}
            aria-expanded={fixesOpen}
            aria-controls={panelId}
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-brand-800 hover:bg-brand-50"
          >
            {fixesOpen ? 'Hide fixes' : 'See fixes'}
            <Icon
              name="arrow-right"
              size={16}
              className={`transition-transform ${fixesOpen ? 'rotate-90' : ''}`}
            />
            <span className="sr-only"> for week {week.weekNumber}</span>
          </button>
        ) : null}
        {showMessageLink ? (
          <Link
            to={`/message?week=${week.weekStart}`}
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-brand-800 hover:bg-brand-50"
          >
            <Icon name="message" size={16} />
            Message your manager
            <span className="sr-only"> about week {week.weekNumber}</span>
          </Link>
        ) : null}
      </div>
      {onToggleFixes ? <div id={panelId}>{fixesOpen ? fixPanel : null}</div> : null}
    </li>
  );
});
