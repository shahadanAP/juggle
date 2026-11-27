import { useMemo } from 'react';
import { DateTime } from 'luxon';
import { STATUS_WORD } from '../../lib/status';
import type { LoadStatus, PlannerInput, WeekLoad } from '../../types';
import { weeksAhead } from './weeksAhead';
import { Icon } from '../ui';
import { BAR_MAX } from './LoadBar';

/** The fill by status: calm pen blue, highlighter yellow when tight, red only when overloaded. Always with its word. */
const FILL: Record<LoadStatus, string> = { green: 'bg-brand-300', amber: 'bg-highlight shadow-[inset_0_0_0_1.5px_var(--color-load-work-edge)]', red: 'bg-over' };
const WORD_TONE: Record<LoadStatus, string> = { green: 'text-ink-muted', amber: 'text-ink', red: 'text-over' };

/**
 * Home's glance at the Crunch Radar: four columns, one per week, each a load bar on the same scale
 * with its status word. A week over the 24 h off-campus limit says so right here. Tapping jumps to
 * the full radar further down.
 */
export function WeeksStrip({ input }: { input: PlannerInput }) {
  const weeks = useMemo(() => weeksAhead(input), [input]);
  if (weeks.length === 0) return null;
  const overCap = weeks.filter((w) => w.overWorkCap);
  const label = (w: WeekLoad, i: number) => (i === 0 ? 'This week' : DateTime.fromISO(w.weekStart).toFormat('LLL d', { locale: 'en-US' }));
  return (
    <section aria-labelledby="weeks-strip-title" className="mb-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="weeks-strip-title" className="meta text-ink-muted">Your weeks ahead</h3>
        <a href="#crunch-radar" className="-mr-1 inline-flex min-h-11 items-center gap-0.5 px-1 text-sm font-semibold text-brand-800">
          Crunch Radar
          <Icon name="chevron-down" size={16} />
        </a>
      </div>
      <ol className="grid grid-cols-4 gap-2">
        {weeks.map((w, i) => {
          const pct = Math.min(1, w.load / BAR_MAX) * 100;
          return (
            <li key={w.weekStart} className="min-w-0" aria-label={`${label(w, i)}: ${STATUS_WORD[w.status]}, ${Math.round(w.load * 100)}% of free time${w.overWorkCap ? ', off-campus work over 24 h' : ''}`}>
              <span aria-hidden="true" className="relative block h-12 overflow-hidden rounded-control bg-paper-sunk">
                <span className={`absolute inset-x-0 bottom-0 ${FILL[w.status]}`} style={{ height: `${pct}%` }} />
                {/* All free time used: the line every week is measured against. */}
                <span className="absolute inset-x-0 border-t border-dashed border-ink-muted/50" style={{ bottom: `${100 / BAR_MAX}%` }} />
              </span>
              <span aria-hidden="true" className="mt-1 block truncate text-xs font-semibold text-ink">{label(w, i)}</span>
              <span aria-hidden="true" className={`flex items-center gap-1 truncate text-[11px] font-bold ${WORD_TONE[w.status]}`}>
                {w.status === 'red' ? <Icon name="alert" size={12} /> : null}
                {STATUS_WORD[w.status]}
              </span>
              {w.overWorkCap ? (
                <span aria-hidden="true" className="nums block truncate text-[11px] font-bold text-tight">
                  Work 24 h+
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {overCap.length > 0 ? (
        <p className="mt-2 flex items-start gap-2 rounded-control border border-tight-line bg-tight-bg px-3 py-2 text-[13px] text-tight">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>
            Off-campus work is over 24 h in {overCap.map((w) => label(w, weeks.indexOf(w)).replace('This week', 'this week')).join(' and ')}. Study-permit rules cap it at 24 h during classes.
          </span>
        </p>
      ) : null}
    </section>
  );
}
