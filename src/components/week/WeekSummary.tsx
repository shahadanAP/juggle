import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, type Category } from './category';
import { Glyph } from './Glyph';
import { busyHours, categoryHours } from './gridModel';
import type { WeekItem } from './weekModel';
import { useWide } from './useWide';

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
  // On a phone the key would take three rows: the total shows, and the breakdown opens on request.
  const roomy = useWide('(min-width: 640px)');
  if (kinds.length === 0) return null;
  const total = (
    <p className="shrink-0 text-sm text-ink-soft">
      <span className="nums font-display text-base font-extrabold text-ink">{wholeHours(busyHours(items))}</span> booked
    </p>
  );
  const legend = (
      <div role="group" aria-label="Pick out a kind of time" className="flex min-w-0 flex-wrap gap-1">
        {kinds.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={only === c}
            onClick={() => onOnly(only === c ? null : c)}
            title={c === 'personal' ? 'Protected time is not counted in booked hours' : `Show only ${CATEGORY[c].label.toLowerCase()}`}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold transition-colors ${only === c ? 'bg-brand-100 text-brand-900' : 'text-ink-soft hover:bg-paper-sunk'}`}
          >
            <span aria-hidden="true" className={`grid size-5 place-items-center rounded-[6px] ${c === 'personal' ? 'bg-load-protected text-load-protected-ink' : CATEGORY[c].block}`}>
              <Glyph name={CATEGORY[c].glyph} size={12} className={c === 'exam' ? 'text-highlight' : ''} />
            </span>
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
          <span aria-hidden="true" className="grid size-5 place-items-center rounded-[6px] border border-dashed border-ink-muted text-ink-soft">
            <Glyph name="free" size={12} />
          </span>
          Daily life
        </button>
      </div>
  );
  if (!roomy) {
    return (
      <section aria-label="Where your hours go">
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
            {total}
            <span className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand-800">
              Details
              <Icon name="chevron-right" size={16} className="transition-transform group-open:rotate-90" />
            </span>
          </summary>
          <div className="pb-1">{legend}</div>
        </details>
      </section>
    );
  }
  return (
    <section aria-label="Where your hours go" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {total}
      {legend}
    </section>
  );
}
