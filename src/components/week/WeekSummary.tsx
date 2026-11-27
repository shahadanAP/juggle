import { useState } from 'react';
import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, type Category } from './category';
import { busyHours, categoryHours } from './gridModel';
import type { WeekItem } from './weekModel';

const wholeHours = (h: number) => `${Math.round(h)} h`;

/**
 * Where the week's booked hours go, as one bar, with a key that doubles as a filter: choose a kind
 * to pick it out on the timetable. Protected personal time isn't booked work, so it stays out of the
 * total and the bar; its chip says so. On a phone the key folds behind "Filter".
 */
export function WeekSummary({ items, only, onOnly }: { items: WeekItem[]; only: Category | null; onOnly: (c: Category | null) => void }) {
  const [open, setOpen] = useState(false);
  const totals = categoryHours(items);
  const kinds = CATEGORIES.filter((c) => totals[c] > 0);
  const booked = kinds.filter((c) => c !== 'personal');
  const all = booked.reduce((sum, c) => sum + totals[c], 0);
  if (kinds.length === 0) return null;
  const showChips = open || only !== null;
  return (
    <section aria-label="Where your hours go" className="rounded-card border border-line bg-paper-raised px-4 py-2.5 shadow-card lg:py-3">
      <div className="flex min-h-9 items-center gap-3">
        <p className="shrink-0 text-sm text-ink-soft">
          <span className="nums font-display text-lg font-extrabold tracking-[-0.02em] text-ink">{wholeHours(busyHours(items))}</span> booked
        </p>
        <div aria-hidden="true" className="flex h-2.5 min-w-0 flex-1 gap-0.5 overflow-hidden rounded-full bg-paper-sunk">
          {booked.map((c) => (
            <span key={c} className={`transition-opacity duration-200 ${CATEGORY[c].solid} ${only && only !== c ? 'opacity-25' : ''}`} style={{ width: `${(totals[c] / Math.max(all, 1e-9)) * 100}%` }} />
          ))}
        </div>
        <button
          type="button"
          aria-expanded={showChips}
          onClick={() => setOpen((o) => !o)}
          className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control px-2 text-[13px] font-semibold text-brand-700 hover:bg-paper-sunk lg:hidden"
        >
          Filter
          <Icon name="chevron-down" size={14} className={`transition-transform ${showChips ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <div role="group" aria-label="Pick out a kind of time" className={`mt-2 flex-wrap gap-1.5 lg:flex ${showChips ? 'flex' : 'hidden'}`}>
        {kinds.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={only === c}
            onClick={() => onOnly(only === c ? null : c)}
            title={c === 'personal' ? 'Protected time is not counted in booked hours' : undefined}
            className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-semibold transition-colors max-lg:min-h-10 ${
              only === c ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-line text-ink-soft hover:bg-paper-sunk'
            }`}
          >
            <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${CATEGORY[c].solid}`} />
            {c === 'personal' ? 'Protected' : CATEGORY[c].label} <span className="nums text-ink">{wholeHours(totals[c])}</span>
            {c === 'personal' ? <span className="font-normal text-ink-muted lg:max-xl:sr-only">not counted</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}
