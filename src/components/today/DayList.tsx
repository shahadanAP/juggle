import type { Course } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, itemLook } from '../week/category';
import type { Run } from './dayPlan';
import { runText } from './runText';

/**
 * The whole day as a list, so every name and time can be read at once (the ribbon shortens names).
 * What has passed is quiet, what is on now is marked, and tapping a row puts it in focus.
 */
export function DayList({ runs, now, tz, courses, selected, onSelect }: { runs: Run[]; now: string; tz: string; courses: Course[]; selected: number | null; onSelect: (i: number) => void }) {
  if (runs.length === 0) return null;
  const at = Date.parse(now);
  return (
    <section aria-labelledby="day-list-title">
      <h2 id="day-list-title" className="meta mb-2 text-ink-muted">Your day</h2>
      <ol className="divide-y divide-line overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
        {runs.map((run, i) => {
          const t = runText(run, courses, tz);
          const over = Date.parse(run.end) <= at;
          const on = Date.parse(run.start) <= at && at < Date.parse(run.end);
          const style = itemLook(run.items[0], courses);
          return (
            <li key={run.key}>
              <button
                type="button"
                aria-current={selected === i ? 'true' : undefined}
                onClick={() => onSelect(i)}
                className={`flex min-h-14 w-full items-center gap-3 border-l-4 px-3 py-2 text-left hover:bg-paper-sunk ${style.stripe} ${selected === i ? 'bg-brand-50' : ''} ${over ? 'opacity-60' : ''}`}
              >
                <span className="nums w-[5.75rem] shrink-0 text-sm font-semibold text-ink-soft sm:w-[7.25rem] sm:whitespace-nowrap">{t.time}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">{[t.code, t.title].filter(Boolean).join(' ')}</span>
                  <span className="flex items-center gap-1 text-xs text-ink-muted">
                    <Icon name={CATEGORY[run.category].icon} size={12} />
                    {t.kind} · {t.length}
                  </span>
                </span>
                {on ? <span className="shrink-0 rounded-full bg-brand-700 px-2 py-0.5 text-xs font-bold text-white">Now</span> : over ? <span className="shrink-0 text-xs font-semibold text-ink-muted">Earlier</span> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
