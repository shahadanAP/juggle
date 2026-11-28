import { formatHours, formatTime } from '../../lib/format';
import { Icon } from '../ui';
import { Countdown } from './Countdown';
import type { DueDetail } from './dueDetails';

/** One day's deadlines side by side: what kind of work, what it is, when, and how much prep is planned. */
export function DueDayCards({ details, tz, onOpen, focus }: { details: DueDetail[]; tz: string; onOpen: (key: string) => void; focus?: boolean }) {
  return (
    <ul className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1">
      {details.map((d) => {
        const name = `${d.course ? `${d.course.code} ` : ''}${d.title}`;
        return (
          <li key={d.due.key} className={`shrink-0 snap-start sm:w-auto sm:min-w-48 sm:flex-1 ${details.length === 1 ? 'w-full' : 'w-[70%] max-w-64'}`}>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`${name}, due ${formatTime(d.due.due, tz)}`}
              onClick={() => onOpen(d.due.key)}
              className={`flex h-full w-full flex-col rounded-card border bg-paper-raised p-3.5 ${focus ? (d.exam ? 'border-load-exam bg-load-exam-soft/40' : 'border-brand-200 bg-brand-50') : 'border-line'} text-left shadow-card transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-800">
                <span className="grid size-6 place-items-center rounded-full bg-brand-50">
                  <Icon name={d.icon} size={13} />
                </span>
                {d.typeLabel}
              </span>
              <span className="mt-2 line-clamp-2 font-display text-base leading-snug font-extrabold text-ink">{d.title}</span>
              <span className="text-[13px] text-ink-muted">{d.course?.code ?? 'Application'}</span>
              {focus ? (
                <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <Countdown due={d.due.due} tone={d.exam ? 'exam' : 'brand'} size="lg" />
                  <span className="nums text-lg font-extrabold whitespace-nowrap text-ink">due {formatTime(d.due.due, tz)}</span>
                </span>
              ) : null}
              <span className="nums mt-auto flex items-end justify-between gap-2 pt-3">
                {focus ? null : <span className="text-lg font-extrabold whitespace-nowrap text-ink sm:text-xl">{formatTime(d.due.due, tz)}</span>}
                <span className="text-xs font-semibold text-ink-muted">{d.plannedHours > 0 ? `${formatHours(d.plannedHours)} of prep planned` : 'No prep left'}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
