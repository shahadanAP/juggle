import type { ISODate } from '../../types';
import type { SemesterWeek } from './semesterModel';
import { groupByTier, TIER } from './workloadTier';
import { spotKey } from '../rescue/spotKeys';

/**
 * The term in three groups: low, moderate and high weeks. Each says how many there are, how much of
 * the term that is, and lists its weeks; tap a week to look at it below. High is filled with the
 * theme colour, because those are the weeks to plan ahead for.
 */
export function TierSummary({ weeks, selected, onSelect }: { weeks: SemesterWeek[]; selected: ISODate; onSelect: (weekStart: ISODate) => void }) {
  const groups = groupByTier(weeks);
  const total = weeks.length || 1;
  return (
    <ul aria-label="Weeks by workload" className="grid gap-3 sm:grid-cols-3">
      {groups.map((g) => {
        const t = TIER[g.tier];
        const high = g.tier === 'high';
        const muted = high ? 'text-brand-100' : 'text-ink-muted';
        return (
          <li key={g.tier} className={`flex flex-col rounded-[22px] p-5 ${high ? 'bg-brand-700 text-white shadow-[0_16px_32px_-20px_var(--color-brand-700)]' : t.soft}`}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className={`nums font-display text-5xl leading-none font-extrabold tracking-tight ${high ? 'text-white' : 'text-ink'}`}>{g.weeks.length}</p>
                <p className={`mt-2 flex items-center gap-2 text-[15px] font-bold ${high ? 'text-white' : t.text}`}>
                  <span aria-hidden="true" className={`size-2.5 rounded-full ${high ? 'bg-highlight' : t.bar}`} />
                  {t.word} week{g.weeks.length === 1 ? '' : 's'}
                </p>
              </div>
              {g.overloaded > 0 ? (
                <span className="flex items-center gap-1.5 rounded-full bg-today px-2.5 py-1 text-xs font-bold text-ink"><span aria-hidden="true" className="size-3 rounded-[3px] bg-caution" />{g.overloaded} over capacity</span>
              ) : null}
            </div>
            <p className={`nums mt-1.5 text-xs ${muted}`}>
              {t.hint} · {Math.round((g.weeks.length / total) * 100)}% of term
            </p>
            {g.weeks.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {g.weeks.map((w) => {
                  const on = w.weekStart === selected;
                  const past = w.timing === 'past';
                  return (
                    <button
                      key={w.weekStart}
                      data-spot={spotKey('week', w.weekStart)}
                      type="button"
                      onClick={() => onSelect(w.weekStart)}
                      aria-pressed={on}
                      aria-label={`Week ${w.weekNumber}, ${Math.round(w.load * 100)}% full${w.load > 1 ? ', over capacity' : ''}${past ? ', past' : ''}`}
                      title={`Week ${w.weekNumber}: ${Math.round(w.load * 100)}% full`}
                      className={`nums grid size-8 place-items-center rounded-full text-[13px] font-bold transition-all duration-150 ${
                        on
                          ? high
                            ? 'bg-highlight text-ink'
                            : 'bg-brand-700 text-white'
                          : high
                            ? `bg-white/15 text-white hover:bg-white/25 ${w.load > 1 ? 'ring-2 ring-caution' : ''}`
                            : `bg-paper-raised text-ink shadow-[0_1px_2px_rgb(15_16_19/0.06)] hover:bg-white ${w.load > 1 ? 'ring-2 ring-caution' : ''}`
                      } ${past && !on ? 'opacity-45' : ''}`}
                    >
                      {w.weekNumber}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className={`mt-4 text-xs ${muted}`}>None this term</p>
            )}
            {g.ahead > 0 && g.ahead !== g.weeks.length ? <p className={`mt-auto pt-3 text-xs ${muted}`}>{g.ahead} still ahead · faded ones are done</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
