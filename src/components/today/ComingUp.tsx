import { DateTime } from 'luxon';
import type { DueDetail } from './dueDetails';
import { dayWord } from './dueGroups';

export interface ComingDue {
  detail: DueDetail;
  daysLeft: number;
}

/** The next few deadlines after today, as compact rows: a date chip, what it is and how far off. */
export function ComingUp({ items, tz, onOpen }: { items: ComingDue[]; tz: string; onOpen: (key: string) => void }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="coming-up-title">
      <h2 id="coming-up-title" className="meta mb-2 text-ink-muted">Coming up this week</h2>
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
                <span aria-hidden="true" className="grid w-10 shrink-0 rounded-control bg-brand-50 py-1 text-center leading-none text-brand-900">
                  <span className="text-[10px] font-bold uppercase">{date.toFormat('ccc', { locale: 'en-US' })}</span>
                  <span className="nums mt-0.5 font-display text-base font-extrabold">{date.day}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{detail.title}</span>
                  <span className="block truncate text-xs text-ink-muted">{detail.course?.code ?? detail.typeLabel}</span>
                </span>
                <span className="nums shrink-0 text-xs font-semibold text-ink-soft">{dayWord(daysLeft)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
