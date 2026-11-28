import type { ReactNode } from 'react';
import { DateTime } from 'luxon';
import { formatHours, formatTime } from '../../lib/format';
import type { DueDetail } from './dueDetails';
import { Countdown } from './Countdown';
import { dayWord } from './dueGroups';

export interface ComingDue {
  detail: DueDetail;
  daysLeft: number;
}

/** The next few deadlines after today, as compact rows: a date chip, what it is and how far off. */
export function ComingUp({
  items,
  tz,
  onOpen,
  title = 'Coming up',
  id = 'coming-up-title',
  more,
}: {
  items: ComingDue[];
  tz: string;
  onOpen: (key: string) => void;
  title?: string;
  id?: string;
  /** A last row, e.g. a link to everything else. */
  more?: ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="meta mb-2 text-ink-muted">{title}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
        {items.map(({ detail, daysLeft }) => {
          const date = DateTime.fromISO(detail.due.due, { zone: tz });
          const name = `${detail.course ? `${detail.course.code} ` : ''}${detail.title}`;
          return (
            <li key={detail.due.key}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${name}, due ${date.toFormat('ccc, LLL d', { locale: 'en-US' })}`}
                onClick={() => onOpen(detail.due.key)}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-paper-sunk"
              >
                <span aria-hidden="true" className={`grid w-11 shrink-0 rounded-control py-1.5 text-center leading-none ${detail.exam ? 'bg-load-exam-soft text-load-exam-ink' : 'bg-brand-50 text-brand-900'}`}>
                  <span className="text-[10px] font-bold uppercase">{date.toFormat('ccc', { locale: 'en-US' })}</span>
                  <span className="nums mt-0.5 font-display text-base font-extrabold">{date.day}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">{detail.title}</span>
                  <span className="block truncate text-xs text-ink-muted">
                    {detail.course?.code ?? detail.typeLabel}
                    {detail.exam ? ' · Exam' : ''}
                    {detail.plannedHours > 0 ? ` · ${formatHours(detail.plannedHours)} planned` : ''}
                  </span>
                </span>
                {daysLeft <= 3 ? (
                  <Countdown due={detail.due.due} tone={detail.exam ? 'exam' : 'brand'} size="sm" />
                ) : (
                  <span className="nums shrink-0 rounded-full bg-paper-sunk px-2.5 py-1 text-right text-xs font-semibold text-ink-soft">{dayWord(daysLeft)}</span>
                )}
              </button>
            </li>
          );
        })}
        {more ? <li>{more}</li> : null}
      </ul>
    </section>
  );
}
