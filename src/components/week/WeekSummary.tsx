import { CATEGORIES, CATEGORY, type Category } from './category';
import { busyHours, categoryHours } from './gridModel';
import type { WeekItem } from './weekModel';

const wholeHours = (h: number) => `${Math.round(h)} h`;

/**
 * The week's colour key in one line, with each kind's hours. Each entry is also a filter: choose a
 * kind to pick it out on the timetable. Protected personal time isn't booked work, so it stays out
 * of the total.
 */
export function WeekSummary({
  items,
  only,
  onOnly,
  life,
  onLife,
}: {
  items: WeekItem[];
  only: Category | null;
  onOnly: (c: Category | null) => void;
  /** Whether travel, meals and free time are drawn. */
  life: boolean;
  onLife: (show: boolean) => void;
}) {
  const totals = categoryHours(items);
  const kinds = CATEGORIES.filter((c) => totals[c] > 0);
  if (kinds.length === 0) return null;
  return (
    <section aria-label="Where your hours go" className="flex items-center gap-x-3">
      <p className="shrink-0 text-sm text-ink-soft">
        <span className="nums font-display text-base font-extrabold text-ink">{wholeHours(busyHours(items))}</span> booked
      </p>
      <div role="group" aria-label="Pick out a kind of time" className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
        {kinds.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={only === c}
            onClick={() => onOnly(only === c ? null : c)}
            title={c === 'personal' ? 'Protected time is not counted in booked hours' : `Show only ${CATEGORY[c].label.toLowerCase()}`}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold transition-colors ${only === c ? 'bg-brand-100 text-brand-900' : 'text-ink-soft hover:bg-paper-sunk'}`}
          >
            <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${CATEGORY[c].solid}`} />
            {c === 'personal' ? 'Protected' : CATEGORY[c].label} <span className="nums text-ink-muted">{wholeHours(totals[c])}</span>
          </button>
        ))}
        <button
          type="button"
          aria-pressed={life}
          onClick={() => onLife(!life)}
          title="Travel, meals, rest, chores and free time. Study is never planned over them."
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold transition-colors ${life ? 'bg-paper-sunk text-ink' : 'text-ink-muted hover:bg-paper-sunk'}`}
        >
          <span aria-hidden="true" className="size-2.5 rounded-[3px] border border-dashed border-ink-muted" />
          Daily life
        </button>
      </div>
    </section>
  );
}
