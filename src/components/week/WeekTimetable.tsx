import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { DateTime } from 'luxon';
import { lifeBlocks, type LifeBlock } from '../../logic/day';
import { canPlaceAt } from '../../logic';
import { formatTime, nowIso, toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { dueDetail, type DueDetail } from '../today/dueDetails';
import { DuePicker } from '../today/DuePicker';
import { DueSheet } from '../today/DueSheet';
import { dueOn } from '../today/todayModel';
import { useNow } from '../today/useNow';
import { categoryOf, type Category } from './category';
import { DayPicker } from './DayPicker';
import { DeleteZone } from './DeleteZone';
import { examSittingsOn, type ExamSitting } from './exams';
import { GridDay } from './GridDay';
import { hourOn, hourRange } from './gridModel';
import { ItemSheet } from './ItemSheet';
import { useMoveGlide } from './MoveMarks';
import { useFitHeight } from './useFitHeight';
import { useWide } from './useWide';
import { noStudyOn, weeksTouched, type WeekItem } from './weekModel';
import { timeProblem } from './editItemModel';
import { WeekSummary } from './WeekSummary';

export interface WeekTimetableProps {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  days: { date: ISODate; items: WeekItem[] }[];
  tz: string;
  today: ISODate;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  /** The page's Edit toggle: only while on do movable blocks show they can be dragged, or can be. */
  editing: boolean;
  /** Drag-to-reschedule on desktop, same-day only: moving a block always pins it afterwards. */
  onMoveBlock?: (blockId: string, newStart: ISODateTime, newEnd: ISODateTime) => void;
  /** Dropped on the delete zone: remove the block from the plan entirely. */
  onDeleteBlock?: (blockId: string) => void;
  /** Day view: show one column even on desktop, same narrow layout phones already use. */
  forceDay?: boolean;
  /** Rearrange mode, desktop only: opens the add-event form from a hovered empty slot. */
  onAddHere?: () => void;
  /** Edit an item (any kind; fixed ones ask to be unlocked first). In Rearrange mode a click goes straight here. */
  onEditItem?: (item: WeekItem) => void;
  /** Fixed items the student unlocked to drag (ids). */
  unlocked?: ReadonlySet<string>;
  /** An unlocked item was dropped at a new time: confirm before saving. */
  onDropItem?: (item: WeekItem, start: ISODateTime, end: ISODateTime) => void;
  /** A drop that breaks a calendar rule: what was dropped, where, and why not. */
  onRefused?: (item: WeekItem, start: ISODateTime, end: ISODateTime, reason: string) => void;
  /** A day's "No study" mark was pressed. */
  onAllowStudy?: (date: ISODate) => void;
  /** Calendar controls (e.g. Rearrange), shown at the right of the legend row above the grid. */
  toolbar?: ReactNode;
  /** The day shown in Day view (and on phones), when the page controls it; else it is kept here. */
  day?: ISODate | null;
  onDay?: (date: ISODate) => void;
}

const SWIPE_PX = 48;
const NO_LIFE: LifeBlock[] = [];
const NO_SITTINGS: ExamSitting[] = [];
/** Room kept under the grid: a margin on desktop, the tab bar on a phone. */
const GAP_WIDE = 20;
const GAP_PHONE = 80;

/**
 * The week as a timetable that fits the screen: all seven days side by side (one at a time on a
 * phone), with the hours scaled to the height available. Boxes say only what they are; pointing at
 * one shows more, clicking opens it, and tapping a date widens that day to read it in full.
 */
export function WeekTimetable({ input, schedule, days, tz, today, movedFrom, addedIds, pinDisabled, onTogglePin, editing, onMoveBlock, onDeleteBlock, forceDay, onAddHere, onEditItem, unlocked, onDropItem, onRefused, onAllowStudy, toolbar, day, onDay }: WeekTimetableProps) {
  const now = useNow();
  const reallyWide = useWide();
  // Day view reuses the same narrow, single-column layout phones already get; drag still works
  // (it only ever needed desktop, not a 7-wide grid), so pass the real width through for that.
  const wide = reallyWide && !forceDay;
  const [only, setOnly] = useState<Category | null>(null);
  // Off until asked: meals and travel between every block made the week hard to read.
  const [showLife, setShowLife] = useState(false);
  const [ownPick, setOwnPick] = useState<ISODate | null>(null);
  const picked = day !== undefined ? day : ownPick;
  const setPicked = (date: ISODate) => (onDay ? onDay(date) : setOwnPick(date));
  const [focus, setFocus] = useState<ISODate | null>(null);
  const [dragging, setDragging] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openDue, setOpenDue] = useState<DueDetail | null>(null);
  const [choosing, setChoosing] = useState<DueDetail[] | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  // Derived once per week/plan change, not on every render (drags, hovers and sheets re-render this).
  const dates = useMemo(() => days.map((d) => d.date), [days]);
  const firstDate = dates[0];
  const life = useMemo(() => (showLife ? weeksTouched(firstDate).flatMap((w) => lifeBlocks(input, w)) : NO_LIFE), [showLife, input, firstDate]);
  // The day shown on phones: the one chosen, else today, else the first with something on it.
  const chosen = picked && dates.includes(picked) ? picked : dates.includes(today) ? today : (days.find((d) => d.items.length)?.date ?? dates[0]);
  const focused = wide && focus && dates.includes(focus) ? focus : null;
  const [first, last] = useMemo(() => hourRange(days, tz, now), [days, tz, now]);
  const height = useFitHeight(body, { gap: wide ? GAP_WIDE : GAP_PHONE, min: 360, max: 2400 });
  const hourPx = height / (last - first);
  const grid = useRef<HTMLDivElement>(null);
  useMoveGlide(grid, `${hourPx}:${firstDate}`);
  // A label on every hour when there is room, else every other hour.
  const step = hourPx >= 22 ? 1 : 2;
  // `now` (the minute tick) keeps the details' "still to do" blocks as fresh as before.
  const due = useMemo(
    () => new Map(days.map((d) => [d.date, dueOn(input, d.date).map((x) => dueDetail(x, input, schedule, nowIso()))])),
    [days, input, schedule, now],
  );
  const dueRow = (wide ? dates : [chosen]).some((d) => (due.get(d)?.length ?? 0) > 0);
  const items = useMemo(() => days.flatMap((d) => d.items), [days]);
  const sittingsByDay = useMemo(() => new Map(days.map((d) => [d.date, examSittingsOn(input, d.date)])), [days, input]);
  const lifeByDay = useMemo(
    () => new Map(dates.map((date) => [date, life.filter((b) => toLocalDate(new Date(b.startMs).toISOString(), tz) === date)])),
    [dates, life, tz],
  );
  const open = items.find((i) => i.id === openItem);
  const nowDate = toLocalDate(now, tz);
  const nowHour = dates.includes(nowDate) ? hourOn(nowDate, now, tz) : null;
  // Where "now" sits in the gutter, on the same whole-pixel grid as the hour lines; null off-range.
  const nowY = nowHour !== null && nowHour >= first && nowHour < last ? Math.round((nowHour - first) * hourPx) : null;
  const midnight = DateTime.fromISO(today, { zone: tz });
  const columns = wide ? `4.25rem ${dates.map((d) => (d === focused ? 'minmax(0,3.2fr)' : 'minmax(0,1fr)')).join(' ')}` : '3.5rem minmax(0,1fr)';

  function onPointerUp(e: PointerEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || wide) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
    const next = dates[dates.indexOf(chosen) + (dx < 0 ? 1 : -1)];
    if (next) setPicked(next);
  }

  // Drag-to-reschedule: desktop only (a packed phone timetable is too easy to mis-drag). Checked live
  // against the real schedule as the block moves, and committed the same way on drop. `date` is the
  // day under the pointer right now — same day as the block's own, or a different one.
  function moveTarget(blockId: string, deltaMinutes: number, date: ISODate): { start: ISODateTime; end: ISODateTime } | null {
    const block = schedule?.blocks.find((b) => b.id === blockId);
    if (!block) return null;
    return shiftTo(block, deltaMinutes, date);
  }
  function shiftTo(span: { start: ISODateTime; end: ISODateTime }, deltaMinutes: number, date: ISODate): { start: ISODateTime; end: ISODateTime } {
    const block = span;
    // Move to the target day first (keeping wall-clock time, so DST shifts are handled the way
    // Luxon handles any other local-time arithmetic), then apply the vertical (same-day) offset.
    const shiftDay = (iso: ISODateTime) => DateTime.fromISO(iso, { zone: tz }).set({ year: DateTime.fromISO(date).year, month: DateTime.fromISO(date).month, day: DateTime.fromISO(date).day });
    const shift = (iso: ISODateTime) => (shiftDay(iso).plus({ minutes: deltaMinutes }).toUTC().toISO() as ISODateTime);
    return { start: shift(block.start), end: shift(block.end) };
  }
  const canDrag = reallyWide && editing && !!onMoveBlock && !!schedule;
  const onCheckMove = canDrag
    ? (blockId: string, deltaMinutes: number, date: ISODate) => {
        const target = moveTarget(blockId, deltaMinutes, date);
        if (!target) return { ok: false, reason: "Can't move this." };
        return canPlaceAt(input, schedule!, blockId, target.start, target.end, nowIso());
      }
    : undefined;
  const itemOf = (blockId: string) => items.find((i) => i.kind === 'block' && i.block.id === blockId);
  /** Saves a new time for a study block, or says why it can't have it. */
  function commitBlock(blockId: string, to: { start: ISODateTime; end: ISODateTime }) {
    const check = canPlaceAt(input, schedule!, blockId, to.start, to.end, nowIso());
    const item = itemOf(blockId);
    if (check.ok) onMoveBlock!(blockId, to.start, to.end);
    else if (item) onRefused?.(item, to.start, to.end, check.reason);
  }
  const onDropMove = canDrag
    ? (blockId: string, deltaMinutes: number, date: ISODate) => {
        const target = moveTarget(blockId, deltaMinutes, date);
        if (target) commitBlock(blockId, target);
      }
    : undefined;
  const onDeleteDrop = canDrag && onDeleteBlock ? (blockId: string) => onDeleteBlock(blockId) : undefined;
  const plus = (iso: ISODateTime, minutes: number) => DateTime.fromISO(iso).plus({ minutes }).toUTC().toISO() as ISODateTime;
  const onResizeBlock = canDrag
    ? {
        check: (blockId: string, d: number) => {
          const b = schedule!.blocks.find((x) => x.id === blockId);
          return b ? canPlaceAt(input, schedule!, blockId, b.start, plus(b.end, d), nowIso()) : { ok: false };
        },
        commit: (blockId: string, d: number) => {
          const b = schedule!.blocks.find((x) => x.id === blockId);
          if (b) commitBlock(blockId, { start: b.start, end: plus(b.end, d) });
        },
      }
    : undefined;
  /** Saves a new time for a class, shift, event or protected time, or says why it can't have it. */
  function commitItem(item: WeekItem, to: { start: ISODateTime; end: ISODateTime }) {
    const why = schedule ? timeProblem(input, schedule, item, to, nowIso()) : null;
    if (why) onRefused?.(item, to.start, to.end, why);
    else onDropItem!(item, to.start, to.end);
  }
  const onResizeUnlocked = reallyWide && editing && onDropItem ? (item: WeekItem, d: number) => commitItem(item, { start: item.start, end: plus(item.end, d) }) : undefined;
  const onDropUnlocked =
    reallyWide && editing && onDropItem
      ? (item: WeekItem, deltaMinutes: number, date: ISODate) => commitItem(item, shiftTo(item, deltaMinutes, date))
      : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <WeekSummary items={items} only={only} onOnly={setOnly} life={showLife} onLife={setShowLife} />
        </div>
        {toolbar}
      </div>
      <DayPicker days={days} tz={tz} today={today} chosen={chosen} due={due} onChoose={setPicked} desktop={forceDay} />
      {items.length === 0 ? <p className="text-center text-sm text-ink-muted">A quiet week. Add something with +</p> : null}
      <div
        ref={grid}
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
        onKeyDown={(e) => e.key === 'Escape' && setFocus(null)}
        style={{ gridTemplateColumns: columns }}
        // select-none while dragging is possible: a drag gesture started on one block otherwise
        // still reads as a text-selection drag everywhere else in the grid (headers, dates, labels).
        className={`relative grid touch-pan-y rounded-card border border-line bg-paper-raised pr-0.5 pb-1 shadow-card transition-[grid-template-columns] duration-300 ease-out motion-reduce:transition-none ${canDrag ? 'select-none' : ''}`}
      >
        <div aria-hidden="true" className="nums flex flex-col text-right text-[10px] font-medium text-ink-muted">
          {/* Matches GridDay's own header height exactly, so the hour grid still lines up. */}
          <div className={forceDay ? 'hidden' : 'hidden h-14 lg:block'} />
          {dueRow ? <div className="flex h-[33px] items-center justify-end pr-2 text-[11px] font-semibold">Due</div> : null}
          <div ref={body} className="relative border-t border-transparent" style={{ height: (last - first) * hourPx }}>
            {Array.from({ length: Math.ceil((last - first) / step) }, (_, i) => i * step).map((h) => {
              const y = Math.round(h * hourPx);
              // An hour label the current time would sit on top of steps aside for it.
              if (nowY !== null && Math.abs(y - nowY) < 14) return null;
              // Like an iOS picker wheel: hours shrink and fade the further they are from now.
              const away = nowY === null ? null : Math.abs(y - nowY) / hourPx;
              const wheel = away === null ? undefined : { fontSize: Math.max(9, 12.5 - away * 0.9), opacity: `max(var(--hour-fade, 0.3), ${1 - away * 0.13})` };
              return (
                <span
                  key={h}
                  className={`absolute right-2 whitespace-nowrap transition-[font-size,opacity] duration-500 ${away !== null && away < 1.5 ? 'text-ink-soft' : ''} ${h === 0 ? 'translate-y-0.5' : '-translate-y-1/2'}`}
                  style={{ top: y, ...wheel }}
                >
                  {formatTime(midnight.plus({ hours: first + h }).toUTC().toISO() ?? '', tz)}
                </span>
              );
            })}
            {nowY !== null ? (
              <span className="nums absolute right-2 z-10 -translate-y-1/2 text-[12px] leading-none font-semibold whitespace-nowrap text-ink lg:text-[13.5px]" style={{ top: nowY }}>
                {formatTime(now, tz)}
              </span>
            ) : null}
          </div>
        </div>
        {days.map((day, i) => (
          <GridDay
            key={day.date}
            date={day.date}
            items={day.items}
            sittings={sittingsByDay.get(day.date) ?? NO_SITTINGS}
            life={lifeByDay.get(day.date) ?? NO_LIFE}
            courses={input.courses}
            due={due.get(day.date) ?? []}
            noStudy={noStudyOn(input, day.date)}
            onAllowStudy={onAllowStudy ? () => onAllowStudy(day.date) : undefined}
            dueRow={dueRow}
            range={[first, last]}
            now={now}
            tz={tz}
            hourPx={hourPx}
            detail={!wide || day.date === focused}
            peek={wide ? (i >= 4 ? 'left' : 'right') : null}
            today={today}
            isToday={day.date === nowDate}
            nowHour={nowHour}
            chosen={day.date === chosen}
            single={forceDay}
            focused={day.date === focused}
            onFocus={() => setFocus((cur) => (cur === day.date ? null : day.date))}
            isDimmed={(item) => only !== null && categoryOf(item) !== only}
            movedFrom={movedFrom}
            addedIds={addedIds}
            pinDisabled={pinDisabled}
            onTogglePin={onTogglePin}
            onMoveBlock={onCheckMove}
            onDropBlock={onDropMove}
            onDeleteBlock={onDeleteDrop}
            unlocked={unlocked}
            onDropItem={onDropUnlocked}
            onResizeBlock={onResizeBlock}
            onResizeItem={onResizeUnlocked}
            onAddHere={canDrag ? onAddHere : undefined}
            onDragStateChange={({ dragging: d, armed }) => {
              setDragging(d);
              setDeleteArmed(armed);
            }}
            onOpenItem={(item) => (editing && onEditItem ? onEditItem(item) : setOpenItem(item.id))}
            onOpenDue={setOpenDue}
            onOpenManyDue={setChoosing}
          />
        ))}
      </div>
      {onDeleteBlock ? <DeleteZone active={dragging} armed={deleteArmed} /> : null}
      {open ? <ItemSheet item={open} tz={tz} courses={input.courses} pinDisabled={pinDisabled} onTogglePin={onTogglePin} onEdit={onEditItem ? () => { setOpenItem(null); onEditItem(open); } : undefined} onClose={() => setOpenItem(null)} /> : null}
      {openDue ? <DueSheet detail={openDue} input={input} now={now} tz={tz} onClose={() => setOpenDue(null)} /> : null}
      {choosing ? (
        <DuePicker
          title="Due this day"
          details={choosing}
          onPick={(key) => {
            setOpenDue(choosing.find((d) => d.due.key === key) ?? null);
            setChoosing(null);
          }}
          onClose={() => setChoosing(null)}
        />
      ) : null}
    </div>
  );
}
