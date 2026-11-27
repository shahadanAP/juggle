import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatHours, formatWeekRange } from '../../lib/format';
import type { ISODate } from '../../types';
import { Button, ButtonLink, Icon, StatusBadge } from '../ui';
import { DueCard } from './DueCard';
import { EstBadge } from './EstBadge';
import type { SemesterWeek } from './semesterModel';

function StepButton({ label, icon, onClick }: { label: string; icon: 'arrow-left' | 'arrow-right'; onClick?: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={!onClick} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-paper-sunk disabled:opacity-30">
      <Icon name={icon} size={18} />
    </button>
  );
}

export interface WeekDetailProps {
  week: SemesterWeek;
  tz: string;
  dueByDate: Map<ISODate, string[]>;
  onPrevious?: () => void;
  onNext?: () => void;
  /** Present for upcoming overloaded weeks. */
  onToggleFixes?: () => void;
  fixesOpen: boolean;
  fixPanel?: ReactNode;
  showMessageLink: boolean;
}

/** The week picked on the chart: whether it fits, what's due, and what to do about it. */
export function WeekDetail({ week, tz, dueByDate, onPrevious, onNext, onToggleFixes, fixesOpen, fixPanel, showMessageLink }: WeekDetailProps) {
  const headingId = useId();
  const panelId = useId();
  const current = week.timing === 'current';
  const when = current ? 'This week' : week.timing === 'past' ? 'Past week' : week.isBreak ? 'Break week' : null;
  /** What to say about a day with deadlines stacked on it, for the bolt on its cards. */
  const sameDay = (date: ISODate) => {
    if (!week.sameDayFlags.includes(date)) return undefined;
    const n = dueByDate.get(date)?.length ?? 0;
    return `${n >= 2 ? `${n} things` : '2 or more things'} due ${formatDate(date, tz)}`;
  };

  return (
    <section aria-labelledby={headingId} data-week={week.weekStart} data-timing={week.timing} className="scroll-mt-20 rounded-panel border border-line bg-paper-raised p-3 shadow-card sm:p-5">
      <header className="flex items-center gap-2">
        <StepButton label="Previous week" icon="arrow-left" onClick={onPrevious} />
        <div className="min-w-0 flex-1 text-center">
          <h2 id={headingId} aria-live="polite" className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink">
            Week {week.weekNumber}
          </h2>
          <p className="text-sm text-ink-muted">{formatWeekRange(week.weekStart)}{when ? ` · ${when}` : ''}</p>
        </div>
        <StepButton label="Next week" icon="arrow-right" onClick={onNext} />
      </header>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
        <StatusBadge status={week.status} size="sm" />
        <span className="nums text-sm text-ink-soft">{formatHours(week.demandH)} of work, {formatHours(week.capacityH)} free</span>
        {week.confidence === 'estimated' ? <EstBadge /> : null}
      </div>
      {week.overWorkCap ? (
        <p className="nums mt-2 flex items-center justify-center gap-1.5 text-sm font-semibold text-over">
          <Icon name="alert" size={15} />
          {formatHours(week.offCampusH)} of off-campus work (limit 24 h)
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {onToggleFixes ? (
          <Button size="sm" variant={fixesOpen ? 'secondary' : 'primary'} onClick={onToggleFixes} aria-expanded={fixesOpen} aria-controls={panelId} icon={<Icon name="bolt" size={16} />}>
            {fixesOpen ? 'Hide fixes' : 'See fixes'}
          </Button>
        ) : null}
        {week.timing !== 'past' ? (
          <ButtonLink to={current ? '/week' : `/week?week=${week.weekStart}`} variant="ghost" size="sm" icon={<Icon name="calendar" size={16} />}>
            Open this week
          </ButtonLink>
        ) : null}
        {showMessageLink ? (
          <Link to={`/message?week=${week.weekStart}`} className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-semibold text-brand-800 hover:bg-brand-50">
            <Icon name="message" size={16} />
            Message your manager
          </Link>
        ) : null}
      </div>
      {onToggleFixes ? <div id={panelId}>{fixesOpen ? fixPanel : null}</div> : null}
      {week.due.length > 0 ? (
        <ul aria-label={`Due in week ${week.weekNumber}`} tabIndex={0} className="mt-4 flex snap-x gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:overflow-visible">
          {week.due.map((d) => <DueCard key={d.id} entry={d} sameDay={sameDay(d.date)} />)}
        </ul>
      ) : (
        <p className="mt-4 text-center text-sm text-ink-muted">Nothing due this week.</p>
      )}

    </section>
  );
}
