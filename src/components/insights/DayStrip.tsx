import { DateTime } from 'luxon';
import type { DayAnswers } from './insightsModel';

const HATCH = 'repeating-linear-gradient(135deg, var(--color-line-strong) 0 2px, transparent 2px 5px)';
const FILL = { done: 'bg-brand-700', partly: 'bg-brand-300', not_done: '' } as const;
const WORD = { done: 'done', partly: 'partly done', not_done: 'not done' } as const;
const SHOWN = 4;

/** The last 14 days: one square per checked-in session, so a student sees which days things happened. */
export function DayStrip({ days }: { days: DayAnswers[] }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-bold text-ink">Last 14 days</p>
      <ol className="mt-2 grid grid-cols-14 items-end gap-1">
        {days.map((d) => {
          const date = DateTime.fromISO(d.date).toFormat('ccc, LLL d', { locale: 'en-US' });
          const name = d.results.length ? `${date}: ${d.results.map((r) => WORD[r]).join(', ')}` : `${date}: no check-in`;
          return (
            <li key={d.date} aria-label={name} title={name} className="flex h-[4.5rem] flex-col-reverse items-stretch gap-0.5">
              {d.results.length === 0 ? <span className="h-1 rounded-full bg-line" /> : null}
              {d.results.slice(0, SHOWN).map((r, i) => (
                <span key={i} className={`h-4 rounded-[4px] ${FILL[r]}`} style={r === 'not_done' ? { backgroundImage: HATCH, backgroundColor: 'var(--color-paper-sunk)' } : undefined} />
              ))}
            </li>
          );
        })}
      </ol>
      <p aria-hidden="true" className="nums mt-1 flex justify-between text-[11px] text-ink-muted">
        <span>{DateTime.fromISO(days[0].date).toFormat('LLL d', { locale: 'en-US' })}</span>
        <span>Today</span>
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-ink-soft">
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-brand-700" />Done</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-brand-300" />Partly</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-paper-sunk" style={{ backgroundImage: HATCH }} />Not done</span>
      </p>
    </div>
  );
}
