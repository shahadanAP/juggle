import { formatPercent } from '../../lib/format';
import type { ISODate } from '../../types';
import type { Semester, SemesterWeek } from './semesterModel';

/** Width of the left column, where the rows are named. */
const LABEL = '2.75rem';
const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
/** Colour says one thing at a time: red doesn't fit, dark is the picked week, grey has passed. */
function barColour(w: SemesterWeek, picked: boolean): string {
  if (w.timing === 'past') return picked ? 'bg-ink-muted' : 'bg-line-strong';
  if (w.status === 'red') return 'bg-over';
  return picked ? 'bg-brand-700' : 'bg-brand-300';
}

/**
 * The whole term on one chart. A bar per week shows how full it is (work against free time), one
 * line marks full, and a count under a week says how many exams it has. Every column is a button (tap, drag along it,
 * or use the arrow keys) that picks the week shown underneath.
 */
export function SemesterChart({ semester, selected }: { semester: Semester; selected: ISODate }) {
  const { weeks } = semester;
  const cols = { gridTemplateColumns: `${LABEL} repeat(${weeks.length}, minmax(0, 1fr))` };
  // The scale always leaves room above "full"; a week with almost no free time is cut off at the top.
  const max = Math.min(1.6, Math.max(1.25, ...weeks.map((w) => w.load * 1.12)));


  return (
    <div className="relative select-none">
      <div aria-hidden="true">
        {/* How full each week is */}
        <div className="relative grid h-44 sm:h-56" style={cols}>
          <span className="absolute right-0 left-0 border-t-2 border-dashed border-ink/35" style={{ bottom: pct(1 / max) }}>
            <span className="absolute -top-2.5 left-0 bg-paper-raised pr-1.5 text-xs font-bold text-ink-soft">Full</span>
          </span>
          <span />
          {weeks.map((w) => {
            const on = w.weekStart === selected;
            const height = Math.max(0.03, Math.min(w.load, max) / max);
            return (
              <span key={w.weekStart} className="relative">
                <span className={`absolute bottom-0 left-1/2 w-[72%] max-w-8 -translate-x-1/2 rounded-t-[5px] transition-[height,background-color] duration-300 ${barColour(w, on)}`} style={{ height: pct(height) }} />
                {on ? (
                  <span className="nums absolute left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink px-1.5 py-px text-[11px] font-bold text-paper" style={{ bottom: `calc(${pct(height)} + 4px)` }}>
                    {formatPercent(w.load)}
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
