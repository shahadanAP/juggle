import type { Course, GradeEntry } from '../../types';
import { pct } from './gradeText';

/**
 * The whole course as one strip: each item as wide as its weight and filled as high as its mark.
 * Tried marks are striped. The cards underneath say the same in words, so screen readers skip it.
 */
export function WeightStrip({ course, grades, tried }: { course: Course; grades: GradeEntry[]; tried: Record<string, number> }) {
  const items = course.deliverables.filter((d) => d.weightPct > 0);
  return (
    <div aria-hidden="true" data-testid="weights" className="flex h-11 gap-0.5">
      {items.map((d) => {
        const mark = grades.find((g) => g.deliverableId === d.id)?.scorePct;
        const what = mark === undefined ? tried[d.id] : undefined;
        const height = mark ?? what;
        return (
          <span
            key={d.id}
            title={`${d.title}: ${pct(d.weightPct)} of the grade`}
            style={{ flexGrow: d.weightPct, flexBasis: 0 }}
            className={`relative min-w-0 overflow-hidden rounded-[8px] ${mark === undefined ? 'border-2 border-dashed border-line-strong bg-paper-raised' : 'bg-paper-sunk'}`}
          >
            {height !== undefined ? (
              <span
                className={`absolute inset-x-0 bottom-0 transition-[height] duration-300 ${mark === undefined ? 'bg-brand-200' : 'bg-brand-300'}`}
                style={{
                  height: `${height}%`,
                  backgroundImage: mark === undefined ? 'repeating-linear-gradient(45deg, transparent 0 5px, rgb(255 255 255 / 0.7) 5px 8px)' : undefined,
                }}
              />
            ) : null}
            {/* Narrow slices stay blank; their name and weight are on the card and in the tooltip. */}
            {d.weightPct >= 8 ? (
              <>
                <span className="nums relative block truncate px-1.5 pt-1 text-[11px] leading-tight font-bold text-ink">{pct(d.weightPct)}</span>
                <span className="relative block truncate px-1.5 text-[11px] leading-tight text-ink-soft max-sm:hidden">{d.title}</span>
              </>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
