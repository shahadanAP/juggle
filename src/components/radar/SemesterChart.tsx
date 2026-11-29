import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { formatLoad } from '../../lib/format';
import type { ISODate } from '../../types';
import { shortDay, weekName } from './chartText';
import { KIND } from './kinds';
import { LOW_MAX, MODERATE_MAX, TIER, tierOf } from './workloadTier';
import type { Semester, SemesterWeek } from './semesterModel';

/** Width of the left column, where the rows are named (wider once there is room for whole words). */
const LABEL = 'var(--label)';
/** The deadline rows under the chart, most important first. */
const ROWS = ['exam', 'graded', 'application'] as const;
const pct = (value: number) => `${(value * 100).toFixed(2)}%`;
/** A week belongs to the month most of it falls in (its Thursday's, three days on). */
const monthOf = (w: SemesterWeek) => shortDay(new Date(Date.parse(w.weekStart) + 3 * 86_400_000).toISOString().slice(0, 10), 'LLL');

/**
 * Colour is the week's workload tier, in the theme's indigo from light (low) to deep (high); yellow
 * caution stripes only when a week holds more work than free time. A week that is over keeps its colour, faded.
 */
function barColour(w: SemesterWeek): string {
  const colour = w.load > 1 ? 'bg-caution' : TIER[tierOf(w.load)].bar;
  return `${colour}${w.timing === 'past' ? ' opacity-45' : ''}`;
}

/** The key under the chart: every colour also has its word. */
const LEGEND = [
  { swatch: TIER.low.bar, word: 'Low' },
  { swatch: TIER.moderate.bar, word: 'Moderate' },
  { swatch: TIER.high.bar, word: 'High' },
  { swatch: 'bg-caution', word: 'Overloaded' },
  { swatch: 'bg-brand-200 opacity-45', word: 'Done' },
];

/**
 * The whole term on one chart. A bar per week shows how full it is (work against free time) and one
 * line marks full; under it, how many exams, assignments and applications are due each week. Every
 * column is a button: tap, drag along it or use the arrow keys to pick the week shown underneath;
 * double-click or Enter opens that week.
 */
export function SemesterChart({
  semester,
  selected,
  onSelect,
  onOpen,
}: {
  semester: Semester;
  selected: ISODate;
  onSelect: (weekStart: ISODate) => void;
  onOpen: (weekStart: ISODate) => void;
}) {
  const { weeks } = semester;
  const track = useRef<HTMLDivElement>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const dragging = useRef(false);
  const cols = { gridTemplateColumns: `${LABEL} repeat(${weeks.length}, minmax(0, 1fr))` };
  const at = weeks.findIndex((w) => w.weekStart === selected);
  // The scale always leaves room above "full"; a week with almost no free time is cut off at the top.
  const max = Math.min(1.6, Math.max(1.25, ...weeks.map((w) => w.load * 1.12)));

  function pick(clientX: number) {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const i = Math.min(weeks.length - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * weeks.length)));
    if (weeks[i].weekStart !== selected) onSelect(weeks[i].weekStart);
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that is already gone can't be captured; picking still works without it.
    }
    pick(e.clientX);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) pick(e.clientX);
  };
  const stop = () => {
    dragging.current = false;
  };
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      onOpen(selected);
      return;
    }
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: weeks.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = Math.min(weeks.length - 1, Math.max(0, next));
    onSelect(weeks[i].weekStart);
    options.current[i]?.focus();
  }

  return (
    <div>
    <div className="relative select-none [--label:2.75rem] sm:[--label:5.75rem]">
      <div aria-hidden="true">
        {/* How full each week is */}
        <div className="relative grid h-44 sm:h-56" style={cols}>
          {/* Faint tier zones behind the bars: a bar's height reads as its tier. */}
          <span className="pointer-events-none absolute right-0 left-0 bottom-0 bg-brand-50/40" style={{ height: pct(LOW_MAX / max) }}>
          </span>
          <span className="pointer-events-none absolute right-0 left-0 bg-brand-100/40" style={{ bottom: pct(LOW_MAX / max), height: pct((MODERATE_MAX - LOW_MAX) / max) }}>
          </span>
          <span className="pointer-events-none absolute right-0 left-0 bg-brand-200/30" style={{ bottom: pct(MODERATE_MAX / max), height: pct((1 - MODERATE_MAX) / max) }}>
          </span>
          <span className="absolute right-0 left-0 border-t-2 border-dashed border-ink/35" style={{ bottom: pct(1 / max) }}>
            <span className="absolute -top-2.5 left-0 bg-paper-raised pr-1.5 text-xs font-bold text-ink-soft">Full</span>
          </span>
          <span />
          {weeks.map((w) => {
            const on = w.weekStart === selected;
            const height = Math.max(0.03, Math.min(w.load, max) / max);
            return (
              <span key={w.weekStart} className="relative">
                <span className={`absolute bottom-0 left-1/2 w-[72%] max-w-8 -translate-x-1/2 rounded-t-[5px] transition-[height,background-color] duration-300 ${barColour(w)}`} style={{ height: pct(height) }} />
                {on ? (
                  <span className="nums absolute left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink px-1.5 py-px text-[11px] font-bold text-paper" style={{ bottom: `calc(${pct(height)} + 4px)` }}>
                    {formatLoad(w.load)}
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
        {/* Week numbers, then the month each run of weeks starts */}
        <div className="grid border-t border-line-strong pt-1.5" style={cols}>
          <span className="text-xs font-semibold text-ink-muted">Week</span>
          {weeks.map((w, i) => (
            <span key={w.weekStart} className="flex flex-col items-center">
              <span className={`nums grid h-5 w-full max-w-6 place-items-center rounded-[6px] text-[11px] font-bold max-[359px]:text-[9px] ${w.weekStart === selected ? 'bg-brand-700 text-white' : w.timing === 'past' ? 'text-ink-muted' : 'text-ink'}`}>{w.weekNumber}</span>
              <span className={`mt-0.5 h-1 w-1 rounded-full ${w.timing === 'current' ? 'bg-brand-700' : ''}`} />
              <span className="h-4 self-start text-[11px] whitespace-nowrap text-ink-muted">{i === 0 || monthOf(weeks[i - 1]) !== monthOf(w) ? monthOf(w) : ''}</span>
            </span>
          ))}
        </div>
        {/* What's due: one row per kind, named at the left, so no legend is needed */}
        {ROWS.filter((kind) => weeks.some((w) => w.due.some((d) => d.kind === kind))).map((kind) => (
          <div key={kind} data-row={kind} className="grid h-7 items-center border-t border-line sm:h-9" style={cols}>
            <span className="text-xs font-semibold text-ink-soft">
              <span className="sm:hidden">{KIND[kind].short}</span>
              <span className="hidden sm:inline">{KIND[kind].row}</span>
            </span>
            {weeks.map((w) => {
              const n = w.due.filter((d) => d.kind === kind).length;
              return (
                <span key={w.weekStart} className="flex items-center justify-center">
                  {n > 0 ? (
                    <span data-week-count={w.weekStart} className={`nums grid size-3.5 place-items-center rounded-full text-[10px] leading-none font-extrabold ring-1 ring-current/25 ring-inset max-[359px]:size-3 max-[359px]:text-[8px] sm:size-6 sm:text-xs ${KIND[kind].tint} ${w.timing === 'past' ? 'opacity-40' : ''}`}>
                      {n}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div
        ref={track}
        role="listbox"
        aria-label="Weeks of the term"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        className="absolute inset-y-0 right-0 grid cursor-pointer touch-pan-y"
        style={{ left: LABEL, gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
      >
        {weeks.map((w, i) => (
          <button
            key={w.weekStart}
            ref={(el) => {
              options.current[i] = el;
            }}
            type="button"
            role="option"
            aria-selected={w.weekStart === selected}
            aria-label={weekName(w)}
            title={`Week ${w.weekNumber}: ${formatLoad(w.load)} full. Double-click to open it.`}
            onDoubleClick={() => onOpen(w.weekStart)}
            tabIndex={w.weekStart === selected ? 0 : -1}
            onClick={() => onSelect(w.weekStart)}
            className={`rounded-[8px] transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:outline-none ${w.weekStart === selected ? 'bg-brand-700/6' : 'hover:bg-ink/5'}`}
          />
        ))}
      </div>
    </div>
      <ul aria-label="What the colours mean" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-ink-soft">
        {LEGEND.map((l) => (
          <li key={l.word} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-2.5 rounded-sm ${l.swatch}`} />
            {l.word}
          </li>
        ))}
      </ul>
    </div>
  );
}