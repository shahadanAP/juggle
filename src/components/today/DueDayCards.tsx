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
              className={`flex h-full w-full flex-col rounded-card border bg-paper-raised p-3.5 ${focus ? (d.exam ? 'border-load-exam-soft bg-load-exam-soft/40' : 'border-brand-200 bg-brand-50') : 'border-line'} text-left shadow-card transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
            >
              {focus ? (
                <>
                  {/* Home's due-today card: the name and the time are the key facts, so they lead. */}
                  {/* The clock sits on its own row with the kind, so it never covers a long name. */}
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    {d.typeLabel.toLowerCase() !== d.title.toLowerCase() ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-800">
                        <span className="grid size-6 place-items-center rounded-full bg-brand-50">
                          <Icon name={d.icon} size={13} />
                        </span>
                        {d.typeLabel}
                      </span>
                    ) : null}
                    <Countdown due={d.due.due} tone={d.exam ? 'exam' : 'brand'} size="md" />
                  </span>
                  <span className="mt-1.5 font-display text-xl leading-snug font-extrabold break-words text-ink">{d.course ? `${d.course.code} ${d.title}` : d.title}</span>
                  <span className="nums mt-1 text-base font-semibold text-ink">Today at {formatTime(d.due.due, tz)}</span>
                  <span className="nums mt-auto pt-2 text-sm text-ink-soft">{d.plannedHours > 0 ? `${formatHours(d.plannedHours)} of prep planned` : 'No prep left'}</span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-800">
                    <span className="grid size-6 place-items-center rounded-full bg-brand-50">
                      <Icon name={d.icon} size={13} />
                    </span>
                    {d.typeLabel}
                  </span>
                  <span className="mt-2 line-clamp-2 font-display text-base leading-snug font-extrabold text-ink">{d.title}</span>
                  <span className="text-[13px] text-ink-muted">{d.course?.code ?? 'Application'}</span>
                  <span className="nums mt-auto flex items-end justify-between gap-2 pt-3">
                    <span className="text-lg font-extrabold whitespace-nowrap text-ink sm:text-xl">{formatTime(d.due.due, tz)}</span>
                    <span className="text-xs font-semibold text-ink-muted">{d.plannedHours > 0 ? `${formatHours(d.plannedHours)} of prep planned` : 'No prep left'}</span>
                  </span>
                </>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
