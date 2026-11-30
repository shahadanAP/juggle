import { useRef, useState, type CSSProperties } from 'react';
import { motion, type PanInfo } from 'motion/react';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { Course, ISODate, ISODateTime } from '../../types';
import { Icon } from '../ui';
import { BlockPeek } from './BlockPeek';
import { BlockText } from './BlockText';
import { CATEGORY, ESTIMATED_BLOCK, PROTECTED_HATCH, categoryOf, itemLook } from './category';
import { dayAtX } from './dragTarget';
import { DropGhost } from './DropGhost';
import { cascadeBox, type Placed } from './gridModel';
import { itemLabel } from './itemStyle';
import { ResizeHandle } from './ResizeHandle';
import type { WeekItem } from './weekModel';
import { spotKey, spots } from '../rescue/spotKeys';

export interface GridBlockProps {
  placed: Placed;
  hourPx: number;
  tz: string;
  now: ISODateTime;
  /** A wide column (a widened day, or the phone's day view): titles and times are written out. */
  detail: boolean;
  /** Where the hover card opens, or null on screens without room for one. */
  peek: 'left' | 'right' | null;
  /** Hours shown, to open the hover card upwards near the bottom. */
  hours: number;
  /** Faded because another kind is being looked at. */
  dimmed: boolean;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: (item: WeekItem) => void;
  /** For naming: a course code plus a short title. */
  courses: Course[];
  /** Drag-to-reschedule, desktop only, same day or a different one: a live check as the block is
   * dragged, and the drop itself. Undefined when this run can't be dragged (more than one item, a
   * class/shift/protected item, done). */
  drag?: {
    /** Minutes of vertical offset from the block's current start, and the day under the pointer
     * right now; returns whether that drop is valid. */
    check: (deltaMinutes: number, date: ISODate) => { ok: boolean; reason?: string };
    onDrop: (deltaMinutes: number, date: ISODate) => void;
    /** Dropped on the delete zone instead of a day: removes the block. Omitted entirely disables
     * drag-out-to-delete for this block (none today — every draggable block can be deleted this way). */
    onDelete?: () => void;
    /** Drag the bottom edge: change the length by this many minutes (check live, then commit). */
    resize?: { check: (deltaMinutes: number) => { ok: boolean; reason?: string }; commit: (deltaMinutes: number) => void };
  };
  /** Whether any block anywhere is mid-drag right now, and whether it's currently poised over the
   * delete zone, so the (single, shared) delete zone can show and react without every idle block
   * rendering its own copy. */
  onDragStateChange?: (state: { dragging: boolean; armed: boolean }) => void;
}

/** Protected time: a faint hatch, so it stays quiet next to real work. */
const HOUR = 3_600_000;
/** A run's blocks sit this far apart, so each reads as its own piece. */
const GAP = 1;

/** An ISO instant, moved to `date` (keeping wall-clock time) and shifted by whole minutes. */
function shiftIso(iso: string, minutes: number, date: ISODate, tz: string): string {
  const onDate = DateTime.fromISO(iso, { zone: tz });
  const d = DateTime.fromISO(date, { zone: tz });
  return (onDate.set({ year: d.year, month: d.month, day: d.day }).plus({ minutes }).toUTC().toISO() as string);
}

/** Stacking order: later starts sit on top, and classes and shifts always above flexible time. */
function stackOrder(item: WeekItem, tz: string): number {
  const at = DateTime.fromISO(item.start, { zone: tz });
  const fixed = item.kind === 'class' || item.kind === 'shift';
  return 10 + Math.round((at.hour * 60 + at.minute) / 15) + (fixed ? 100 : 0);
}

/**
 * One box on the timetable: an item, or a run of back-to-back blocks of one task. In the overview it
 * shows only what it is (the course code, or its name); pointing at it shows the rest, and clicking
 * opens everything. Each block in a run keeps its own tap target and pin.
 */
/** Snap drag offsets to this many minutes, so a drop always lands on a clean time. */
const SNAP_MIN = 15;

export function GridBlock({ placed, hourPx, tz, now, detail, peek, hours, dimmed, movedFrom, addedIds, pinDisabled, onTogglePin, onOpen, courses, drag, onDragStateChange }: GridBlockProps) {
  const [peeking, setPeeking] = useState(false);
  // Minutes added to (or taken off) the end while the bottom edge is being dragged.
  const [resizing, setResizing] = useState<{ delta: number; ok: boolean } | null>(null);
  const [dragState, setDragState] = useState<{
    deltaMinutes: number;
    date: ISODate;
    ok: boolean;
    reason?: string;
    x: number;
    y: number;
    shadow?: { left: number; width: number; top: number; height: number };
    deleting: boolean;
  } | null>(null);
  // True only while a real drag (not a plain click) is in progress or just finished: the click
  // handlers below check this so a small drag-then-release never also opens the details sheet.
  const dragHappened = useRef(false);
  const { run, top, height, depth, col, cols } = placed;
  const first = run.items[0];
  const category = categoryOf(first);
  const box = cascadeBox(depth, col, cols);
  const px = Math.max(14, height * hourPx - 2);
  const past = Date.parse(run.end) <= Date.parse(now);
  // Happening right now: in focus, the way the time column brings the current time forward.
  const live = !past && Date.parse(run.start) <= Date.parse(now);
  const label = itemLabel(first, courses);
  const estimated = first.kind === 'shift' && first.projected;
  const moved = run.items.map((i) => (i.kind === 'block' ? movedFrom.get(i.block.id) : undefined)).find(Boolean);
  const added = run.items.some((i) => i.kind === 'block' && addedIds.has(i.block.id));
  // Only a single, undone study/application/recruiting block can be dragged — never a class, shift,
  // protected item, a multi-item run, or anything already marked done.
  const soleBlock = run.items.length === 1 && first.kind === 'block' ? first.block : undefined;
  // A fixed item (class, shift, protected) the student unlocked: GridDay only hands it `drag` then.
  const unlockedItem = !!drag && run.items.length === 1 && first.kind !== 'block';
  // Study, application and recruiting-time blocks all move; only finished ones stay put.
  const draggable = drag && ((soleBlock && !soleBlock.done) || unlockedItem) ? drag : undefined;
  // The drag-state time now lives in the floating DropGhost tooltip, not the block's own label.
  const tags = [
    moved ? <span key="moved" className="rounded-[4px] bg-brand-700 px-1 text-white">Moved</span> : null,
    added ? <span key="new" className="rounded-[4px] bg-brand-700 px-1 text-white">New</span> : null,
    unlockedItem && first.kind === 'class' ? <span key="unlocked" className="rounded-[4px] bg-ink px-1 text-white">Unlocked · drag</span> : null,

  ].filter(Boolean);
  const style: CSSProperties = {
    // A clear band of white between boxes that follow each other.
    top: top * hourPx + 1.5,
    height: px - 1 + (resizing ? (resizing.delta / 60) * hourPx : 0),
    left: `calc(${box.left}% + 2px)`,
    width: `calc(${box.width}% - 3px)`,
    zIndex: peeking || dragState ? 400 : live ? 350 : stackOrder(first, tz),
  };

  /** The day under the pointer right now. Falls back to this block's own day if the point isn't
   * over any column (e.g. briefly over the hour-label gutter). */
  function dayUnderPointer(event: unknown): ISODate {
    const native = (event as { clientX?: number } | undefined) ?? {};
    if (typeof native.clientX === 'number') {
      const date = dayAtX(native.clientX);
      if (date) return date;
    }
    return DateTime.fromISO(first.start, { zone: tz }).toISODate() as ISODate;
  }

  /** The target day column's own rect, and where this block's box would sit within it — the actual
   * drop-target shadow, in viewport coordinates, portal-rendered regardless of which column it's in. */
  function shadowRect(date: ISODate, deltaMinutes: number): { left: number; width: number; top: number; height: number } | undefined {
    const col = document.querySelector<HTMLElement>(`[data-date="${date}"]`);
    const body = col?.querySelector<HTMLElement>('[data-grid-body]');
    if (!body) return undefined;
    const rect = body.getBoundingClientRect();
    const deltaPx = (deltaMinutes / 60) * hourPx;
    return { left: rect.left, width: rect.width, top: rect.top + top * hourPx + deltaPx, height: px };
  }

  /** True once the pointer is over the delete zone itself — read fresh from its own rect each
   * frame, the same way dayAtX reads a day column's rect, no shared state needed. */
  function overDeleteZone(x: number, y: number): boolean {
    const zone = document.querySelector<HTMLElement>('[data-delete-zone]');
    if (!zone) return false;
    const rect = zone.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function onPan(event: unknown, info: PanInfo) {
    if (!draggable) return;
    dragHappened.current = true;
    // The native event's clientX/Y is always viewport-relative; info.point can be page-relative
    // (includes scroll), which would float the fixed-position tooltip away from the real cursor.
    const native = (event as { clientX?: number; clientY?: number } | undefined) ?? {};
    const x = typeof native.clientX === 'number' ? native.clientX : info.point.x;
    const y = typeof native.clientY === 'number' ? native.clientY : info.point.y;
    if (draggable.onDelete && overDeleteZone(x, y)) {
      onDragStateChange?.({ dragging: true, armed: true });
      setDragState({ deltaMinutes: 0, date: DateTime.fromISO(first.start, { zone: tz }).toISODate() as ISODate, ok: false, x, y, deleting: true });
      return;
    }
    onDragStateChange?.({ dragging: true, armed: false });
    const rawMinutes = (info.offset.y / hourPx) * 60;
    const deltaMinutes = Math.round(rawMinutes / SNAP_MIN) * SNAP_MIN;
    const date = dayUnderPointer(event);
    const check = draggable.check(deltaMinutes, date);
    setDragState({ deltaMinutes, date, ok: check.ok, reason: check.reason, x, y, shadow: shadowRect(date, deltaMinutes), deleting: false });
  }

  function onPanEnd() {
    onDragStateChange?.({ dragging: false, armed: false });
    if (!draggable || !dragState) return setDragState(null);
    if (dragState.deleting) {
      draggable.onDelete?.();
    } else {
      const movedDay = dragState.date !== DateTime.fromISO(first.start, { zone: tz }).toISODate();
      // A drop that breaks a rule is passed on too, so the page can say why and offer another time.
      if (dragState.deltaMinutes !== 0 || movedDay) draggable.onDrop(dragState.deltaMinutes, dragState.date);
    }
    setDragState(null);
    // The click handlers check this on the very next tick; clear it after so a later plain click works.
    setTimeout(() => { dragHappened.current = false; }, 0);
  }

  return (
    <motion.li
      className="absolute touch-none select-none"
      style={style}
      drag={draggable ? true : false}
      dragElastic={0.06}
      dragMomentum={false}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 420, bounceDamping: 28 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
      animate={dragState?.deleting ? { scale: 0.88, opacity: 0.6 } : { scale: 1, opacity: 1 }}
      whileDrag={!dragState?.deleting ? { scale: 1.045, boxShadow: '0 16px 32px rgb(15 16 19 / 0.26)', transition: { type: 'spring', stiffness: 500, damping: 30 } } : undefined}
      onDrag={onPan}
      onDragEnd={onPanEnd}
      onMouseEnter={() => setPeeking(true)}
      onMouseLeave={() => setPeeking(false)}
      onFocus={() => setPeeking(true)}
      onBlur={() => setPeeking(false)}
    >
      <div
        data-kind={first.kind}
        className={`group relative z-10 h-full overflow-clip rounded-[3px] border-l-[3px] transition-[opacity,box-shadow] duration-200 hover:shadow-float ${estimated ? ESTIMATED_BLOCK : itemLook(first, courses).block} ${live ? '-translate-y-[2px] shadow-[0_0_0_1.5px_currentColor,0_6px_12px_-6px_rgb(15_16_19/0.35)]' : ''} ${
          depth > 0 || col > 0 ? 'ring-2 ring-paper-raised' : ''
        } ${moved || added ? 'outline-2 -outline-offset-2 outline-brand-700' : ''} ${
          resizing ? (resizing.ok ? 'outline-2 outline-ok' : 'outline-2 outline-over') : dragState ? (dragState.ok ? 'outline-2 outline-ok' : 'outline-2 outline-over') : draggable ? 'outline-2 -outline-offset-2 outline-dashed outline-brand-600/50' : ''
        } ${dimmed ? 'opacity-20' : past ? 'opacity-80' : ''} ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
        style={{
          ...(first.kind === 'shift' && first.projected ? { borderLeftStyle: 'dashed' } : {}),
          ...(first.kind === 'protected' ? { backgroundImage: PROTECTED_HATCH } : {}),
        }}
      >
        {draggable && !dragState && px >= 44 ? (
          <span aria-hidden="true" className="pointer-events-none absolute right-1 bottom-2 z-10 grid size-4 place-items-center rounded-full bg-white/80 text-ink-soft">
            <Icon name="compare" size={10} />
          </span>
        ) : null}
        <BlockText label={label} item={first} run={run} px={px} detail={detail} tz={tz} tags={tags} movedFrom={moved} courses={courses} live={live} />
        {draggable?.resize && !dragState ? (
          <ResizeHandle
            hourPx={hourPx}
            minutes={(Date.parse(run.end) - Date.parse(run.start)) / 60000}
            label={first.title}
            onPreview={(d) => setResizing(d === null ? null : { delta: d, ok: draggable.resize!.check(d).ok })}
            onCommit={(d) => {
              dragHappened.current = true;
              if (d !== 0) draggable.resize!.commit(d);
              setTimeout(() => { dragHappened.current = false; }, 0);
            }}
          />
        ) : null}
        {resizing ? (
          <span className={`pointer-events-none absolute right-1 bottom-1 z-30 rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold text-white ${resizing.ok ? 'bg-ink' : 'bg-over'}`}>
            {resizing.ok ? `ends ${DateTime.fromISO(run.end, { zone: tz }).plus({ minutes: resizing.delta }).toFormat('h:mm a').toLowerCase()}` : "can't go there"}
          </span>
        ) : null}
        {px >= 96 && first.kind !== 'protected' ? (
          <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 z-10 grid size-5 place-items-center rounded-full bg-current ring-2 ring-white">
            <Icon name={CATEGORY[category].icon} size={10} className="text-white" />
          </span>
        ) : null}
        {run.items.map((item, i) => {
          const offset = ((Date.parse(item.start) - Date.parse(run.start)) / HOUR) * hourPx;
          const end = i === run.items.length - 1 ? px : ((Date.parse(item.end) - Date.parse(run.start)) / HOUR) * hourPx;
          const block = item.kind === 'block' ? item.block : undefined;
          const time = formatTimeRange(item.start, item.end, tz);
          return (
            <div key={item.id} data-spot={spots(spotKey('kind', item.kind === 'block' ? 'study' : item.kind === 'shift' ? 'work' : item.kind), item.kind === 'event' && item.id, block?.taskId.startsWith('prep:') && spotKey('deadline', block.taskId.slice(5)), item.kind === 'class' && spotKey('course', item.title), item.kind === 'shift' && spotKey('work', item.start))} className={`absolute inset-x-0 ${i > 0 ? 'border-t border-dashed border-current/25' : ''}`} style={{ top: offset + (i > 0 ? GAP : 0), height: Math.max(end - offset - (i > 0 ? GAP : 0), 12) }}>
              <button
                type="button"
                onClick={() => {
                  // A real drag (not a plain click) just happened: don't also open the sheet.
                  if (dragHappened.current) return;
                  onOpen(item);
                }}
                aria-haspopup="dialog"
                aria-label={`${item.title}, ${time}: details`}
                className="absolute inset-0 rounded-[3px] focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-inset"
              />
              {block && !block.done ? (
                <>
                  {block.pinned ? <span className="sr-only">Pinned — Juggle won&apos;t move this</span> : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (dragHappened.current) return;
                      onTogglePin(block.id);
                    }}
                    disabled={pinDisabled}
                    aria-label={`${block.pinned ? 'Unpin' : 'Pin'} ${block.title}, ${time}`}
                    title={pinDisabled ? 'Accept or undo the change first' : block.pinned ? "Pinned: Juggle won't move this" : 'Pin it so Juggle never moves it'}
                    className={`absolute top-0 right-0 z-10 flex size-7 items-start justify-end p-0.5 transition-opacity disabled:cursor-not-allowed ${
                      block.pinned ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden'
                    }`}
                  >
                    <span className={`grid size-5 place-items-center rounded-full ${block.pinned ? 'bg-brand-700 text-white' : 'bg-white/95 text-brand-800 shadow-card'}`}>
                      <Icon name="lock" size={11} />
                    </span>
                  </button>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      {peeking && peek && !dragState ? <BlockPeek run={run} tz={tz} movedFrom={moved} side={peek} up={top + height / 2 > hours * 0.65} /> : null}
      {dragState && !dragState.deleting ? (
        <DropGhost
          x={dragState.x}
          y={dragState.y}
          tz={tz}
          ok={dragState.ok}
          reason={dragState.reason}
          category={category}
          label={dragState.date !== DateTime.fromISO(first.start, { zone: tz }).toISODate() ? `Moving to ${DateTime.fromISO(dragState.date).toFormat('ccc LLL d')}` : 'Moving'}
          start={shiftIso(first.start, dragState.deltaMinutes, dragState.date, tz)}
          end={shiftIso(first.end, dragState.deltaMinutes, dragState.date, tz)}
          shadow={dragState.shadow}
        />
      ) : null}
    </motion.li>
  );
}
