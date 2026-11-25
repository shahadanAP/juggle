import { forwardRef, useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../ui';
import { formatDate, formatHours, formatPercent, formatWeekLabel } from '../../lib/format';
import type { ISODate, WeekLoad } from '../../types';
import { LoadBar } from './LoadBar';
import type { WeekTiming } from './radarUtils';

export const EST_EXPLANATION = 'estimated from your usual shifts until the real roster is in';

/** The small "est." marker; its accessible name carries the full explanation. */
export function EstBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[6px] border border-dashed border-line-strong px-1.5 text-xs font-medium text-ink-muted ${className}`}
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
  /** Print "Free time" above the free-time line (the first row of the list). */
  labelLine?: boolean;
  /** The expanded fix panel (rendered under the row). */
  fixPanel?: ReactNode;
}

const ROW_ACTION =
  'inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-medium text-brand-800 transition-colors hover:bg-brand-50';

function SameDayFlag({ date, items, tz }: { date: ISODate; items: string[] | undefined; tz: string }) {
  const count = items && items.length >= 2 ? `${items.length} things` : '2 or more things';
  return (
    <li data-flag="same-day" className="flex items-start gap-2 text-sm text-ink" title={items?.join(', ')}>
      <Icon name="bolt" size={16} className="mt-0.5 shrink-0 text-ink-soft" />
      <span>
        <span className="sr-only">Same-day deadlines: </span>
        {count} due {formatDate(date, tz)}
        {items && items.length >= 2 ? <span className="sr-only">: {items.join(', ')}</span> : null}
      </span>
    </li>
  );
}

/** One week of the Crunch Radar: label, status, load bar against the free-time line, hours, flags, and (red weeks) top items + fixes. */
export const WeekRow = forwardRef<HTMLLIElement, WeekRowProps>(function WeekRow(
  { week, timing, tz, dueByDate, fixesOpen, onToggleFixes, showMessageLink, labelLine = false, fixPanel },
  ref,
) {
  const headingId = useId();
  const panelId = useId();
  const isRed = week.status === 'red';
  const past = timing === 'past';
  const current = timing === 'current';

  const surface = current
    ? 'border-brand-200 bg-paper-raised shadow-card'
    : past
      ? 'border-line bg-paper'
      : 'border-line bg-paper-raised shadow-card';

  return (
    <li
      ref={ref}
      aria-labelledby={headingId}
      aria-current={current ? 'date' : undefined}
      data-week={week.weekStart}
      data-timing={timing}
      className={`scroll-mt-24 rounded-card border p-4 ${surface}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {current ? (
            <p className="mb-1 text-sm font-medium text-ink">
              <span className="highlight">This week</span>
            </p>
          ) : past ? (
            <p className="mb-1 text-sm text-ink-muted">Past week</p>
          ) : null}
          <h3
            id={headingId}
            className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-snug font-semibold ${past ? 'text-ink-soft' : 'text-ink'}`}
          >
            <span className="nums">{formatWeekLabel(week.weekNumber, week.weekStart)}</span>
            {week.confidence === 'estimated' ? <EstBadge /> : null}
          </h3>
        </div>
        <StatusBadge status={week.status} size="sm" className="shrink-0" />
      </div>

      <div className={`flex items-center gap-4 ${labelLine ? 'mt-8' : 'mt-4'}`}>
        <LoadBar load={week.load} status={week.status} muted={past} labelLine={labelLine} className="min-w-0 flex-1" />
        <span className={`nums w-12 shrink-0 text-right text-[15px] font-semibold ${past ? 'text-ink-soft' : 'text-ink'}`}>
          {formatPercent(week.load)}
        </span>
      </div>
      <p className="nums mt-1.5 text-sm text-ink-soft">
        {formatHours(week.demandH)} needed / {formatHours(week.capacityH)} free
      </p>

      {week.sameDayFlags.length > 0 || week.overWorkCap ? (
        <ul className="mt-3 space-y-1.5">
          {week.sameDayFlags.map((d) => (
            <SameDayFlag key={d} date={d} items={dueByDate.get(d)} tz={tz} />
          ))}
          {week.overWorkCap ? (
            <li className="nums flex items-start gap-2 text-sm text-tight">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
              <span>{formatHours(week.offCampusH)} of off-campus work (limit 24 h)</span>
            </li>
          ) : null}
        </ul>
      ) : null}

      {isRed && week.topItems.length > 0 ? (
        <div className="mt-4">
          <p className="text-sm text-ink-muted">Biggest items this week</p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Biggest items in week ${week.weekNumber}`}>
            {week.topItems.map((item) => (
              <li key={item} className="rounded-[6px] bg-paper-sunk px-2 py-0.5 text-sm text-ink">
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {onToggleFixes || showMessageLink ? (
        <div className="mt-3 -ml-2 flex flex-wrap items-center gap-x-1">
          {onToggleFixes ? (
            <button type="button" onClick={onToggleFixes} aria-expanded={fixesOpen} aria-controls={panelId} className={ROW_ACTION}>
              {fixesOpen ? 'Hide fixes' : 'See fixes'}
              <Icon
                name="arrow-right"
                size={16}
                className={`transition-transform duration-150 ease-out ${fixesOpen ? 'rotate-90' : ''}`}
              />
              <span className="sr-only"> for week {week.weekNumber}</span>
            </button>
          ) : null}
          {showMessageLink ? (
            <Link to={`/message?week=${week.weekStart}`} className={ROW_ACTION}>
              <Icon name="message" size={16} />
              Message your manager
              <span className="sr-only"> about week {week.weekNumber}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
      {onToggleFixes ? <div id={panelId}>{fixesOpen ? fixPanel : null}</div> : null}
    </li>
  );
});
