import { formatHours } from '../../lib/format';

/**
 * "Free" written over each long gap in the day chart, so empty columns read as free time and not as
 * something missing. Decorative: every column already says "Free" to screen readers.
 */
export function DayFree({ gaps, from, to }: { gaps: { from: number; to: number }[]; from: number; to: number }) {
  const pos = (at: number) => ((at - from) / (to - from)) * 100;
  return gaps.map((gap) => (
    <span
      key={gap.from}
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 flex items-center justify-center"
      style={{ left: `${pos(gap.from)}%`, width: `${pos(gap.to) - pos(gap.from)}%` }}
    >
      <span className="nums rounded-full border border-dashed border-line-strong bg-paper-raised px-2 py-1 text-center text-xs leading-tight text-ink-muted sm:px-3">
        <span className="block font-bold text-ink sm:inline">Free</span> <span className="whitespace-nowrap">{formatHours((gap.to - gap.from) / 3_600_000)}</span>
      </span>
    </span>
  ));
}
