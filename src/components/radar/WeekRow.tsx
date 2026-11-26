import { forwardRef, useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import { formatDate, formatHours, formatPercent, formatWeekLabel } from '../../lib/format';
import type { Course, ISODate, WeekLoad } from '../../types';
import { CountUp, Reveal } from '../motion';
import { Icon, StatusBadge } from '../ui';
import { LoadBar } from './LoadBar';
import { courseForLabel, type WeekTiming } from './radarUtils';

export const EST_EXPLANATION = 'estimated from your usual shifts until the real roster is in';

/** The small "est." marker; its accessible name carries the full explanation. */
export function EstBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[6px] border border-dashed border-line-strong bg-paper-raised px-1.5 text-xs font-medium text-ink-muted ${className}`}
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
  /** The plan's courses, so the biggest items wear their course colour. */
  courses?: Course[];
  /** Stagger for the first rows on screen, in ms. */
  revealDelay?: number;
}

const ROW_ACTION =
  'pressable inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-semibold transition-colors';

function SameDayFlag({ date, items, tz }: { date: ISODate; items: string[] | undefined; tz: string }) {
  const count = items && items.length >= 2 ? `${items.length} things` : '2 or more things';
  return (
    <li data-flag="same-day" className="flex items-start gap-2 text-sm text-ink" title={items?.join(', ')}>
      <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-highlight-soft text-ink">
        <Icon name="bolt" size={14} />
      </span>
      <span className="pt-0.5">
        <span className="sr-only">Same-day deadlines: </span>
        {count} due {formatDate(date, tz)}
        {items && items.length >= 2 ? <span className="sr-only">: {items.join(', ')}</span> : null}
      </span>
    </li>
  );
}

/** A big item as a sticky-note chip in its course colour (the label always names the course too). */
function ItemChip({ label, courses }: { label: string; courses: Course[] }) {
  const course = courseForLabel(label, courses);
  if (!course) {
    return (
      <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-sm font-medium text-ink">
        <Icon name={/application/i.test(label) ? 'briefcase' : 'star'} size={14} className="shrink-0 text-ink-soft" />
        {label}
      </li>
    );
  }
  const c = COURSE_CLASSES[courseColor(course.id, courses)];
  return (
    <li className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold ${c.chip}`}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-current opacity-70" />
      {label}
    </li>
  );
}

/**
 * One week of the Crunch Radar: label, status, load bar against the free-time line, hours, flags,
 * and (red weeks) top items + fixes. The row rises in as it scrolls into view and its bar draws
 * itself in, so scrolling the list feels like the forecast sweeping ahead.
 */
export const WeekRow = forwardRef<HTMLLIElement, WeekRowProps>(function WeekRow(
  {
    week,
    timing,
    tz,
    dueByDate,
    fixesOpen,
    onToggleFixes,
    showMessageLink,
    labelLine = false,
    fixPanel,
    courses = [],
    revealDelay = 0,
  },
  ref,
) {
  const headingId = useId();
  const panelId = useId();
  const isRed = week.status === 'red';
  const past = timing === 'past';
  const current = timing === 'current';

  const surface = current
    ? 'border-brand-700 bg-paper-raised shadow-float ring-4 ring-brand-100'
    : past
      ? 'border-line bg-paper/70'
      : isRed
        ? 'border-over-line bg-paper-raised shadow-card'
        : 'border-line bg-paper-raised shadow-card';

  return (
    <li
      ref={ref}
      aria-labelledby={headingId}
      aria-current={current ? 'date' : undefined}
      data-week={week.weekStart}
      data-timing={timing}
      className="scroll-mt-24"
    >
      <Reveal delay={revealDelay}>
        <div className={`relative overflow-hidden rounded-card border p-4 sm:p-5 ${surface} ${onToggleFixes && !fixesOpen ? 'lift' : ''}`}>
          {/* Overloaded weeks carry a red tab on the left edge, like a flagged page in a planner. */}
          {isRed && !past ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-over" /> : null}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {current ? (
                <p className="mb-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800">
                  <Icon name="calendar" size={16} className="shrink-0" />
                  <span className="highlight text-ink">This week</span>
                </p>
              ) : past ? (
                <p className="mb-1 text-sm text-ink-muted">Past week</p>
              ) : null}
              <h3
                id={headingId}
                className={`flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-[17px] leading-snug font-semibold tracking-[-0.01em] ${past ? 'text-ink-soft' : 'text-ink'}`}
              >
                <span className="nums">{formatWeekLabel(week.weekNumber, week.weekStart)}</span>
                {week.confidence === 'estimated' ? <EstBadge /> : null}
              </h3>
            </div>
            <StatusBadge status={week.status} size="sm" className="shrink-0" />
          </div>

          <div className={`flex items-center gap-4 ${labelLine ? 'mt-8' : 'mt-4'}`}>
            <LoadBar load={week.load} status={week.status} muted={past} labelLine={labelLine} className="min-w-0 flex-1" />
            <span
              className={`w-14 shrink-0 text-right font-display text-xl leading-none font-bold tracking-[-0.02em] ${
                past ? 'text-ink-soft' : isRed ? 'text-over' : 'text-ink'
              }`}
            >
              <CountUp value={week.load} format={formatPercent} />
            </span>
          </div>
          <p className="nums mt-2 text-sm text-ink-soft">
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
              <p className="text-sm font-medium text-ink-soft">Biggest items this week</p>
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Biggest items in week ${week.weekNumber}`}>
                {week.topItems.map((item) => (
                  <ItemChip key={item} label={item} courses={courses} />
                ))}
              </ul>
            </div>
          ) : null}

          {onToggleFixes || showMessageLink ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onToggleFixes ? (
                <button
                  type="button"
                  onClick={onToggleFixes}
                  aria-expanded={fixesOpen}
                  aria-controls={panelId}
                  className={`${ROW_ACTION} ${fixesOpen ? 'bg-brand-50 text-brand-800 hover:bg-brand-100' : 'bg-brand-700 text-white hover:bg-brand-800'}`}
                >
                  <Icon name="refresh" size={16} />
                  {fixesOpen ? 'Hide fixes' : 'See fixes'}
                  <Icon
                    name="arrow-right"
                    size={16}
                    className={`transition-transform duration-200 ease-out ${fixesOpen ? 'rotate-90' : ''}`}
                  />
                  <span className="sr-only"> for week {week.weekNumber}</span>
                </button>
              ) : null}
              {showMessageLink ? (
                <Link to={`/message?week=${week.weekStart}`} className={`${ROW_ACTION} text-brand-800 hover:bg-brand-50`}>
                  <Icon name="message" size={16} />
                  Message your manager
                  <span className="sr-only"> about week {week.weekNumber}</span>
                </Link>
              ) : null}
            </div>
          ) : null}
          {onToggleFixes ? <div id={panelId}>{fixesOpen ? fixPanel : null}</div> : null}
        </div>
      </Reveal>
    </li>
  );
});
