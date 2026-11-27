import { formatHours } from '../../lib/format';
import { CATEGORIES, CATEGORY, type Category } from './category';
import { busyHours, categoryHours } from './gridModel';
import type { WeekItem } from './weekModel';

/**
 * Where the week's hours go, as one bar, with a key that doubles as a filter: choose a kind to
 * pick it out on the timetable.
 */
export function WeekSummary({ items, only, onOnly }: { items: WeekItem[]; only: Category | null; onOnly: (c: Category | null) => void }) {
  const totals = categoryHours(items);
  const kinds = CATEGORIES.filter((c) => totals[c] > 0);
  const all = kinds.reduce((sum, c) => sum + totals[c], 0);
  if (all === 0) return null;
  return (
    <section aria-label="Where your hours go" className="rounded-card border border-line bg-paper-raised p-4 shadow-card">
      <p className="flex items-baseline justify-between gap-3">
        <span className="nums font-display text-2xl font-extrabold tracking-[-0.03em] text-ink">{formatHours(busyHours(items))}</span>
        <span className="text-sm text-ink-muted">booked this week</span>
      </p>
      <div aria-hidden="true" className="mt-2.5 flex h-3 gap-0.5 overflow-hidden rounded-full">
        {kinds.map((c) => (
          <span key={c} className={`transition-opacity duration-200 ${CATEGORY[c].solid} ${only && only !== c ? 'opacity-25' : ''}`} style={{ width: `${(totals[c] / all) * 100}%` }} />
        ))}
      </div>
      <div role="group" aria-label="Pick out a kind of time" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {kinds.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={only === c}
            onClick={() => onOnly(only === c ? null : c)}
            className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-colors ${only === c ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-line text-ink-soft hover:bg-paper-sunk'}`}
          >
            <span aria-hidden="true" className={`size-3 rounded-[4px] ${CATEGORY[c].solid}`} />
            {CATEGORY[c].label} <span className="nums text-ink">{formatHours(totals[c])}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
