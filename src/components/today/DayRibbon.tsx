import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { DateTime } from 'luxon';
import { formatTime } from '../../lib/format';
import type { Course } from '../../types';
import { Icon } from '../ui';
import { CATEGORIES, CATEGORY, pastStyle } from '../week/category';
import { isSitting } from '../week/exams';
import { lanesOf, position, type Run } from './dayPlan';
import { runName, runText } from './runText';
import type { CheckInAnswer } from './todayModel';
import { useWidth } from './useWidth';

export interface RibbonPin {
  key: string;
  due: string;
  name: string;
}

/** Text that reads on each solid fill (the light ones take ink). */
const ON_SOLID: Record<Run['category'], string> = {
  class: 'text-white',
  study: 'text-ink',
  work: 'text-ink',
  apply: 'text-ink',
  exam: 'text-white',
  event: 'text-white',
  personal: 'text-ink',
};

const MIN_LABEL_PX = 44;
/** Wide enough to add the course code after the title. */
const WITH_CODE_PX = 150;
/** Time already gone: paper wash plus faint hatching, so it reads as past without colour alone. */
const PAST_HATCH = 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-ink) 9%, transparent) 0 1.5px, transparent 1.5px 6px)';
const PIN_MERGE_PX = 26;

/** "9 am", "noon", "3 pm". */
function tickLabel(ms: number, tz: string): string {
  const dt = DateTime.fromMillis(ms, { zone: tz });
  return dt.hour === 12 ? 'noon' : dt.toFormat('h a', { locale: 'en-US' }).toLowerCase();
}

/** Deadlines close together on the ribbon share one pin. */
function clusterPins(pins: RibbonPin[], range: { from: number; to: number }, width: number): { at: number; pins: RibbonPin[] }[] {
  const out: { at: number; pins: RibbonPin[] }[] = [];
  for (const pin of [...pins].sort((a, b) => a.due.localeCompare(b.due))) {
    const at = position(Date.parse(pin.due), range);
    const last = out.at(-1);
    if (last && (at - last.at) * width < PIN_MERGE_PX) last.pins.push(pin);
    else out.push({ at, pins: [pin] });
  }
  return out;
}

/**
 * The whole day on one line: each run as a coloured block (colour plus its words for screen readers
 * and on hover), deadlines as pins above it, a needle at now. Tap or drag along it to pick what the
 * card below shows; arrow keys do the same.
 */
export function DayRibbon({
  runs,
  range,
  now,
  tz,
  courses,
  pins,
  selected,
  onSelect,
  onOpenPins,
  answers = {},
}: {
  runs: Run[];
  range: { from: number; to: number };
  now: string;
  tz: string;
  courses: Course[];
  pins: RibbonPin[];
  selected: number | null;
  onSelect: (index: number) => void;
  onOpenPins: (keys: string[]) => void;
  /** Today's check-in answers: a block checked in as done gets a tick. */
  answers?: Record<string, CheckInAnswer>;
}) {
  const [measure, width] = useWidth(358);
  const track = useRef<HTMLDivElement>(null);
  const options = useRef<(HTMLDivElement | null)[]>([]);
  const dragging = useRef(false);
  const at = Date.parse(now);
  const nowPos = at >= range.from && at <= range.to ? position(at, range) : null;
  const { lane, count } = lanesOf(runs);
  const pct = (p: number) => `${(p * 100).toFixed(3)}%`;

  // A label every hour when there is room for one, else every three hours.
  const step = (width / (range.to - range.from)) * 3_600_000 >= 48 ? 1 : 3;
  const ticks: number[] = [];
  const firstTick = DateTime.fromMillis(range.from, { zone: tz });
  // Every hour (wide) or every three hours from the start of the range (phone).
  for (let t = firstTick; t.toMillis() < range.to; t = t.plus({ hours: step })) ticks.push(t.toMillis());

  function pickAt(clientX: number) {
    const box = track.current?.getBoundingClientRect();
    if (!box || runs.length === 0) return;
    const t = range.from + ((clientX - box.left) / box.width) * (range.to - range.from);
    const distance = (r: Run) => Math.max(0, Date.parse(r.start) - t, t - Date.parse(r.end));
    let best = 0;
    runs.forEach((r, i) => {
      if (distance(r) < distance(runs[best])) best = i;
    });
    if (best !== selected) onSelect(best);
  }

  function onKeyDown(e: KeyboardEvent) {
    const from = selected ?? -1;
    const next = { ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: runs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = Math.min(runs.length - 1, Math.max(0, next));
    onSelect(i);
    options.current[i]?.focus();
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that is already gone can't be captured; picking still works without it.
    }
    pickAt(e.clientX);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) pickAt(e.clientX);
  };
  const up = () => {
    dragging.current = false;
  };

  return (
    <div ref={measure} className="select-none">
      {/* Deadlines */}
      <div className={`relative ${pins.length > 0 || nowPos !== null ? 'h-10' : 'h-3'}`} aria-label="Deadlines today" role={pins.length > 0 ? 'group' : undefined}>
        {nowPos !== null ? (
          <span aria-hidden="true" className="nums absolute bottom-1 -translate-x-1/2 rounded-full bg-ink px-1.5 py-px text-[11px] font-bold whitespace-nowrap text-paper" style={{ left: `clamp(18px, ${pct(nowPos)}, calc(100% - 18px))` }}>
            Now
          </span>
        ) : null}
        {clusterPins(pins, range, width).map((c) => {
          const passed = c.pins.every((p) => Date.parse(p.due) < at);
          const name = c.pins.map((p) => p.name).join('; ');
          return (
            <button
              key={c.pins[0].key}
              type="button"
              aria-haspopup="dialog"
              aria-label={`Due ${formatTime(c.pins[0].due, tz)}: ${name}`}
              title={name}
              onClick={() => onOpenPins(c.pins.map((p) => p.key))}
              style={{ left: `clamp(24px, ${pct(c.at)}, calc(100% - 24px))` }}
              className="group absolute bottom-0 z-10 flex h-11 min-w-11 -translate-x-1/2 flex-col items-center justify-end"
            >
              <span className={`nums mb-0.5 text-[11px] leading-none font-bold whitespace-nowrap ${passed ? 'text-ink-muted' : 'text-due-now'}`}>
                {formatTime(c.pins[0].due, tz)}
              </span>
              <span
                className={`relative grid size-5 place-items-center rounded-full ring-2 ring-paper transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${passed ? 'bg-line-strong text-ink' : 'bg-due-now text-due-now-ink'}`}
              >
                {c.pins.length > 1 ? <span className="nums text-[11px] font-extrabold">{c.pins.length}</span> : <Icon name="flag" size={11} />}
              </span>
              <span aria-hidden="true" className={`h-1.5 w-0.5 ${passed ? 'bg-line-strong' : 'bg-due-now'}`} />
            </button>
          );
        })}
      </div>

      {/* The day */}
      <div
        ref={track}
        role="listbox"
        aria-label="Your day"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative h-14 cursor-pointer touch-pan-y rounded-control bg-paper-sunk sm:h-16"
      >
        {/* Time already gone, under the blocks: past blocks carry the shared past style themselves. */}
        {nowPos !== null && nowPos > 0 ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 rounded-l-control" style={{ width: pct(nowPos), backgroundImage: PAST_HATCH }} />
        ) : null}
        {runs.map((run, i) => {
          const start = position(Date.parse(run.start), range);
          const end = position(Date.parse(run.end), range);
          const px = (end - start) * width;
          const text = runText(run, courses, tz);
          const on = selected === i;
          const h = 100 / count;
          const blocks = run.items.flatMap((it) => (it.kind === 'block' ? [it.block] : []));
          const ticked = blocks.length > 0 && blocks.every((b) => b.done || answers[b.id] === 'done');
          const name = `${runName(text)}${ticked ? ', done' : ''}`;
          const past = Date.parse(run.end) <= at;
          const look = past ? pastStyle(run.category) : null;
          const fill = look ? `${look.solid} ${look.fade}` : CATEGORY[run.category].solid;
          const ink = past && run.category === 'class' ? 'text-load-class-ink' : ON_SOLID[run.category];
          const exam = isSitting(run.items[0]);
          return (
            <div
              key={run.key}
              ref={(el) => {
                options.current[i] = el;
              }}
              role="option"
              aria-selected={on}
              aria-label={name}
              title={name}
              tabIndex={on || (selected === null && i === 0) ? 0 : -1}
              onClick={() => onSelect(i)}
              style={{ left: `calc(${pct(start)} + 1px)`, width: `max(3px, calc(${pct(end - start)} - 2px))`, top: `calc(${h * lane[i]}% + 4px)`, height: `calc(${h}% - 8px)` }}
              className={`absolute flex items-center overflow-hidden rounded-[6px] px-1.5 outline-none transition-[box-shadow,transform] duration-150 ease-out ${fill} ${ink} ${on ? 'z-20 ring-2 ring-brand-700 ring-offset-2 ring-offset-paper' : 'hover:brightness-110'} focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2`}
            >
              {ticked && px >= 16 ? <Icon name="check-circle" size={13} className="mr-1 shrink-0" /> : null}
              {exam && px >= 16 ? <Icon name="flag" size={12} className="mr-1 shrink-0" /> : null}
              {px >= MIN_LABEL_PX ? (
                <span aria-hidden="true" className="truncate text-[11px] leading-tight font-bold">
                  {run.category === 'class' ? (text.code ?? text.title) : text.title}
                  {run.category !== 'class' && text.code && px >= WITH_CODE_PX ? <span className="font-semibold opacity-80"> · {text.code}</span> : null}
                </span>
              ) : null}
            </div>
          );
        })}
        {nowPos !== null ? (
          <span aria-hidden="true" className="pointer-events-none absolute -inset-y-1 z-30 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: pct(nowPos) }} />
        ) : null}
        {runs.length === 0 ? <span className="absolute inset-0 grid place-items-center text-sm text-ink-muted">Nothing planned</span> : null}
      </div>

      {/* Hours */}
      <div aria-hidden="true" className="relative mt-1 h-5">
        {ticks.map((t) => {
          const p = position(t, range);
          return (
            <span key={t} className="nums absolute top-0.5 -translate-x-1/2 text-[11px] font-semibold whitespace-nowrap text-ink-muted" style={{ left: `clamp(12px, ${pct(p)}, calc(100% - 12px))` }}>
              {tickLabel(t, tz)}
            </span>
          );
        })}
      </div>

      {/* Which colour is which. The blocks' own names already say their kind. */}
      {runs.length > 0 ? (
        <ul aria-hidden="true" className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-semibold text-ink-soft">
          {CATEGORIES.filter((c) => runs.some((run) => run.category === c)).map((c) => (
            <li key={c} className="inline-flex items-center gap-1.5">
              <span className={`size-3 rounded-[4px] ${CATEGORY[c].solid}`} />
              {/* The same word as the day list ("Recruiting · 2 h"). */}
              {c === 'apply' ? 'Recruiting' : CATEGORY[c].label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
