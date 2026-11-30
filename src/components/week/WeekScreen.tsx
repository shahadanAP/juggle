import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DateTime } from 'luxon';
import type { PanInfo } from 'motion/react';
import { useApp } from '../../lib/appState';
import { buildPlanSchedule, isNotImplemented } from '../../lib/engine';
import { formatHours, formatTimeRange, formatWeekRange, nowIso, toLocalDate, weekStartOf } from '../../lib/format';
import { canPlaceAt, dayWords, isStudyFree, moveBlock, nearestFree, newAdhocBlock, onlySleep, rebalance } from '../../logic';
import { AddTask } from './AddTask';
import { useWide } from './useWide';
import { useNow } from '../today/useNow';
import { EditItem } from './EditItem';
import { applyEdit, editProblem, removeEvent, type EditValues } from './editItemModel';
import type { WeekItem } from './weekModel';
import { withDeliverable, type NewTask } from './addTaskModel';
import { track } from '../../lib/store';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult, UserState } from '../../types';
import { Celebrate } from '../motion';
import { Banner, Button, ErrorState, Icon, LoadingState, PageHeader } from '../ui';

const NAV_BUTTON = 'grid min-w-11 place-items-center text-ink-soft transition-colors hover:bg-paper-sunk disabled:cursor-not-allowed disabled:opacity-40 lg:min-w-9';
import { ActivityTray, type ActivityDraft } from './ActivityTray';
import { hasForm } from './changeForms';
import { dayAtX, hoursAtY } from './dragTarget';
import { DropGhost } from './DropGhost';
import { hourRange } from './gridModel';
import { MonthView } from './MonthView';
import { MoveList } from './MoveMarks';
import { defaultMonth, semesterMonths, semesterYears } from './monthModel';
import { RebalanceCard } from './RebalanceCard';
import { MakeRoom } from './room/MakeRoom';
import { changeFor } from './rebalanceChanges';
import { TellJuggle } from './TellJuggle';
import { SomethingCameUp, type SomethingCameUpHandle } from './SomethingCameUp';
import { UnplacedCard } from './UnplacedCard';
import { WeekSidebar } from './WeekSidebar';
import { WeekTimetable } from './WeekTimetable';
import { YearView } from './YearView';
import {
  daysFrom,
  defaultWeek,
  homeStart,
  semesterWeeks,
  tzOf,
  viewStart,
  weekHasConfirmedShifts,
  weekNumberOf,
  weeksTouched,
} from './weekModel';

type View = 'day' | 'week' | 'month' | 'year';
const VIEWS: [View, string][] = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
];

type Notice = { tone: 'success' | 'info'; text: string; undo?: () => void; /** Another time to use, when a drop broke a rule. */ instead?: { label: string; run: () => void } };

/** Where a new activity dragged in from the tray would land right now (see onDraftDrag). */
type DraftDrop = {
  id: string;
  ok: boolean;
  reason?: string;
  x: number;
  y: number;
  start?: ISODateTime;
  end?: ISODateTime;
  shadow?: { left: number; width: number; top: number; height: number };
};

/**
 * The live drop target of a tray drag. It changes on every pointer move, so it lives outside React
 * state: only the floating ghost below re-renders per move, not the whole week screen.
 */
function createDropStore() {
  let value: DraftDrop | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: DraftDrop | null) {
      if (next === value) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
type DropStore = ReturnType<typeof createDropStore>;

/** The tooltip and landing shadow for a tray drag, fed straight from the drop store. */
function DraftGhost({ store, drafts, tz }: { store: DropStore; drafts: ActivityDraft[]; tz: string }) {
  const draftDrop = useSyncExternalStore(store.subscribe, store.get, store.get);
  if (!draftDrop) return null;
  return (
    <DropGhost
      x={draftDrop.x}
      y={draftDrop.y}
      tz={tz}
      ok={draftDrop.ok}
      reason={draftDrop.reason}
      category="study"
      label={drafts.find((d) => d.id === draftDrop.id)?.title}
      start={draftDrop.start ?? nowIso()}
      end={draftDrop.end ?? nowIso()}
      shadow={draftDrop.shadow}
    />
  );
}

const NOTE = 'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold text-ink-soft transition-colors hover:bg-paper-sunk';

/**
 * This week (`/week`): the week's plan with classes, shifts and protected time, pinning,
 * unplaced hours, and "Something came up" → Rebalance card (Accept / Edit / Undo).
 * Expects a plan (`state` non-null); the page handles loading and "no plan yet".
 */
export function WeekScreen({ state }: { state: UserState }) {
  const { setSchedule } = useApp();
  const { input, schedule } = state;
  const [buildError, setBuildError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latestInput = useRef(input);
  useEffect(() => {
    latestInput.current = input;
  });

  // A plan without a schedule yet: build one (loading state while it runs).
  const needsSchedule = schedule === null;
  useEffect(() => {
    if (!needsSchedule) return;
    const t = setTimeout(() => {
      try {
        setSchedule(buildPlanSchedule(latestInput.current, { from: nowIso() }));
      } catch (err) {
        setBuildError(
          isNotImplemented(err)
            ? "Planning study time isn't available in this version yet. Your classes and shifts are saved."
            : "Juggle couldn't plan your study time. Your data is safe; try again.",
        );
      }
    }, 0);
    return () => clearTimeout(t);
  }, [needsSchedule, attempt, setSchedule]);

  if (buildError) {
    return (
      <div>
        <PageHeader kicker="Calendar" title="Your calendar" />
        <ErrorState title="Your week couldn't be planned" message={buildError} onRetry={() => {
            setBuildError(null);
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }
  if (!schedule) return <LoadingState label="Planning your week…" rows={4} />;
  return <WeekView state={state} input={input} schedule={schedule} />;
}

function WeekView({ state, input, schedule }: { state: UserState; input: PlannerInput; schedule: ScheduleResult }) {
  const { setSchedule, updateInput, updateState, canUndo, acceptRebalance, undoRebalance, setRebalanceExplanation } = useApp();
  const [roomOpen, setRoomOpen] = useState(false);
  // On, every block you can drag shows it (a handle and a dashed outline) and can be dragged; off,
  // the timetable is just click-to-open and hover-to-pin, as it always was. Desktop only.
  const [editing, setEditing] = useState(false);
  // The sidebar's own mini calendar browses independently of the week shown (so looking ahead a
  // month there doesn't change what's on screen); null until the student first browses away from
  // the shown week's own month.
  const [sidebarMonth, setSidebarMonth] = useState<ISODate | null>(null);
  const [dayPick, setDayPick] = useState<ISODate | null>(null);
  // Quick ad-hoc activities created in the tray but not yet placed on the grid (title + duration
  // only; not saved anywhere until dragged onto a day, same as the plan said up front).
  const [drafts, setDrafts] = useState<ActivityDraft[]>([]);
  const [dropStore] = useState(createDropStore);
  // The plan as it was before the last suggestion was applied, for Undo.
  const [beforeRoom, setBeforeRoom] = useState<{ input: PlannerInput; schedule: ScheduleResult; after: ScheduleResult } | null>(null);
  const tz = tzOf(input);
  // The clock ticks, so a page left open rolls on to the new day at midnight.
  const today = toLocalDate(useNow(), tz);
  const weeks = useMemo(() => semesterWeeks(input), [input]);
  const current = useMemo(() => defaultWeek(input, today), [input, today]);
  // Before the term starts, the week that opens first is week 1, not this week.
  const thisWeek = weekStartOf(today, tz);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The day "Add" was pressed for (null: the sheet is closed).
  const [addFor, setAddFor] = useState<ISODate | null>(null);
  const [editing_, setEditItem] = useState<WeekItem | null>(null);
  // Fixed items unlocked for dragging, and a drop waiting to be confirmed.
  const [unlocked, setUnlocked] = useState<ReadonlySet<string>>(new Set());
  const [dropped, setDropped] = useState<EditValues | null>(null);
  const wideScreen = useWide();
  const [cheer, setCheer] = useState(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const sheet = useRef<SomethingCameUpHandle>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const unplaced = schedule.unplaced.reduce((sum, u) => sum + u.hours, 0);
  const [params, setParams] = useSearchParams();
  // The week view is seven days from `start`: today unless asked otherwise, so it moves on as the
  // days pass. It lives in the URL (/week?week=2026-10-26), so a link can open any week.
  const home = homeStart(input, today);
  const start = viewStart(input, today, params.get('from'), params.get('week'));
  const plusDays = (date: ISODate, n: number) => DateTime.fromISO(date, { zone: tz }).plus({ days: n }).toISODate() as ISODate;
  function putStart(p: URLSearchParams, next: ISODate) {
    p.delete('week');
    p.delete('from');
    if (next === home) return;
    if (next !== current && next === weekStartOf(next, tz)) p.set('week', next);
    else p.set('from', next);
  }
  const setStart = (next: ISODate) =>
    setParams(
      (p) => {
        putStart(p, next);
        return p;
      },
      { replace: true },
    );
  /** The arrows: seven days at a time, stopping at today on the way past it. */
  function stepWeek(direction: 1 | -1) {
    const next = plusDays(start, 7 * direction);
    const passesHome = direction === 1 ? start < home && next >= home : start > home && next <= home;
    setStart(passesHome ? home : next < weeks[0] ? weeks[0] : next);
  }
  /** The window that has `date` in it: this one, else today's, else that date's calendar week. */
  function startFor(date: ISODate): ISODate {
    const holds = (from: ISODate) => date >= from && date <= plusDays(from, 6);
    if (holds(start)) return start;
    if (holds(home)) return home;
    const monday = weekStartOf(date, tz);
    return monday < weeks[0] ? weeks[0] : monday > weeks[weeks.length - 1] ? weeks[weeks.length - 1] : monday;
  }
  // Day/Week/Month/Year, in the URL too (/week?view=month), defaulting to Week (today's behaviour).
  const rawView = params.get('view');
  const view: View = rawView === 'day' || rawView === 'month' || rawView === 'year' ? rawView : 'week';
  const setView = (next: View) =>
    setParams(
      (p) => {
        if (next === 'week') p.delete('view');
        else p.set('view', next);
        return p;
      },
      { replace: true },
    );
  const months = useMemo(() => semesterMonths(input), [input]);
  const monthStart = (() => {
    const fromParam = params.get('month');
    if (fromParam && months.includes(fromParam as ISODate)) return fromParam as ISODate;
    return defaultMonth(input, today, tz);
  })();
  const monthIndex = months.indexOf(monthStart);
  const setMonthStart = (month: ISODate) =>
    setParams(
      (p) => {
        p.set('month', month);
        return p;
      },
      { replace: true },
    );
  const years = useMemo(() => semesterYears(input), [input]);
  const year = (() => {
    const fromParam = Number(params.get('year'));
    if (fromParam && years.includes(fromParam)) return fromParam;
    return years.includes(DateTime.fromISO(today, { zone: tz }).year) ? DateTime.fromISO(today, { zone: tz }).year : (years[0] ?? DateTime.fromISO(today, { zone: tz }).year);
  })();
  const yearIndex = years.indexOf(year);
  const setYear = (y: number) =>
    setParams(
      (p) => {
        p.set('year', String(y));
        return p;
      },
      { replace: true },
    );
  /** A day picked from Month or Year: open it in Day view. One URL update for both the week and the
   * view: two back-to-back updates would each start from the same old URL, and the second would
   * undo the first. */
  function openDay(date: ISODate) {
    setDayPick(date);
    setParams(
      (p) => {
        putStart(p, startFor(date));
        p.set('view', 'day');
        return p;
      },
      { replace: true },
    );
  }
  /** A month picked from Year: one URL update for both, for the same reason as openDay. */
  function openMonth(month: ISODate) {
    setParams(
      (p) => {
        p.set('month', month);
        p.set('view', 'month');
        return p;
      },
      { replace: true },
    );
  }

  // "Something came up" from the sidebar, Home or search lands here as /week?add=1: open the form.
  useEffect(() => {
    if (params.get('add') !== '1') return;
    setParams((p) => {
      p.delete('add');
      return p;
    }, { replace: true });
    sheet.current?.open();
  }, [params, setParams]);

  const index = weeks.indexOf(weekStartOf(start, tz));
  const days = useMemo(() => daysFrom(input, schedule, start, tz), [input, schedule, start, tz]);
  const end = plusDays(start, 6);
  // The one day Day view shows (phones too): the one picked if it's shown, else today, else the first.
  const shownDay: ISODate = dayPick && days.some((d) => d.date === dayPick) ? dayPick : days.some((d) => d.date === today) ? today : start;
  /** Day view's arrows: one day at a time, moving the seven days along at the ends. */
  function stepDay(delta: number) {
    const next = plusDays(shownDay, delta);
    if (!weeks.includes(weekStartOf(next, tz))) return;
    setStart(startFor(next));
    setDayPick(next);
  }
  const firstDay = weeks[0];
  const lastDay = weeks.length ? plusDays(weeks[weeks.length - 1], 6) : end;
  const shownWeeks = weeksTouched(start);
  const numbers = shownWeeks.filter((w) => weeks.includes(w)).map((w) => weekNumberOf(input, w));
  const weekLabel = numbers.length > 1 ? `Weeks ${numbers[0]}–${numbers[1]}` : `Week ${numbers[0] ?? weekNumberOf(input, shownWeeks[0])}`;
  // The roster to confirm is the one behind the first estimated shift on screen.
  const guess = days.flatMap((d) => d.items).find((i) => i.kind === 'shift' && i.projected);
  const rosterWeek = guess ? weekStartOf(guess.start, tz) : undefined;
  const estimated = !!rosterWeek && !weekHasConfirmedShifts(input, rosterWeek) && input.shiftPatterns.length > 0;
  const breaks = shownWeeks.filter((w) => input.breakWeeks.includes(w)).length;

  const pending = state.lastRebalance;
  const remembered = changeFor(pending?.result);
  const diff = pending?.result.diff;
  const movedFrom = useMemo(() => new Map<string, ISODateTime>((diff?.moved ?? []).map((m) => [m.blockId, m.from.start])), [diff]);
  const addedIds = useMemo(() => new Set((diff?.added ?? []).map((b) => b.id)), [diff]);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  function togglePin(blockId: string) {
    const block = schedule.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const pinned = !block.pinned;
    setSchedule({ ...schedule, blocks: schedule.blocks.map((b) => (b.id === blockId ? { ...b, pinned } : b)) });
    if (pinned) void track('block_pinned', { kind: block.kind });
  }

  function onMoveBlock(blockId: string, newStart: ISODateTime, newEnd: ISODateTime) {
    const before = schedule.blocks.find((b) => b.id === blockId);
    if (!before) return;
    setSchedule(moveBlock(schedule, blockId, newStart, newEnd));
    void track('block_moved', { kind: before.kind });
    setNotice({
      tone: 'success',
      text: `Moved to ${formatTimeRange(newStart, newEnd, tz)}. Pinned so it stays here.`,
      undo: () => {
        setSchedule({ ...schedule, blocks: schedule.blocks.map((b) => (b.id === blockId ? before : b)) });
        setNotice({ tone: 'info', text: 'Moved back.' });
      },
    });
  }

  /** Saves a new deadline or event and replans around it, with Undo back to the plan before. */
  function addTask(task: NewTask) {
    const before = { input, schedule };
    const now = nowIso();
    const { input: next, result } =
      task.kind === 'event'
        ? rebalance(input, schedule, { type: 'add_event', event: task.event }, now)
        : rebalance(withDeliverable(input, task.courseId, task.deliverable), schedule, { type: 'edit_deliverable', deliverable: task.deliverable }, now);
    updateState((st) => ({ ...st, input: next, schedule: result.schedule }));
    setAddFor(null);
    const code = task.kind === 'deliverable' ? input.courses.find((c) => c.id === task.courseId)?.code : undefined;
    const title = task.kind === 'event' ? task.event.title : `${code ? `${code} ` : ''}${task.deliverable.title}`;
    const when = DateTime.fromISO(task.kind === 'event' ? task.event.start : task.deliverable.due!, { zone: tz }).toFormat('ccc LLL d', { locale: 'en-US' });
    setNotice({
      tone: 'success',
      text: `Added ${title} on ${when}.${task.kind === 'deliverable' ? ' Study time is planned for it.' : ''}`,
      undo: () => {
        updateState((st) => ({ ...st, input: before.input, schedule: before.schedule }));
        setNotice({ tone: 'info', text: `Removed ${title}.` });
      },
    });
  }

  /** Saves an edit from the editor (fixed items were unlocked and confirmed there), with Undo. */
  function saveEdit(item: WeekItem, values: EditValues | null) {
    const before = { input, schedule };
    const next = values ? applyEdit(input, schedule, item, values, tz, nowIso()) : removeEvent(input, schedule, item, nowIso());
    updateState((st) => ({ ...st, input: next.input, schedule: next.schedule }));
    setEditItem(null);
    setDropped(null);
    // Saved: it locks again.
    setUnlocked((u) => new Set([...u].filter((id) => id !== item.id)));
    setNotice({
      tone: 'success',
      text: values ? `Updated ${values.title || item.title}. Your plan is adjusted around it.` : `Removed ${item.title}.`,
      undo: () => {
        updateState((st) => ({ ...st, input: before.input, schedule: before.schedule }));
        setNotice({ tone: 'info', text: 'Back as it was.' });
      },
    });
  }

  /** A drop that broke a rule: says why, and offers the nearest time that doesn't. */
  function onRefused(item: WeekItem, start: ISODateTime, end: ISODateTime, reason: string) {
    const block = item.kind === 'block' ? item.block : null;
    const place = block ? { blockId: block.id, taskId: block.taskId, start, end } : null;
    // The same day first; another day only when that one has no room.
    const free = place ? (nearestFree(input, schedule, place, nowIso(), toLocalDate(start, tz)) ?? nearestFree(input, schedule, place, nowIso())) : null;
    // Sleep is theirs to give up: the same time, if they say so.
    const sleepOnly = !!place && onlySleep(input, schedule, place, nowIso());
    setNotice({
      tone: 'info',
      text: `Not moved. ${reason}`,
      instead: block && sleepOnly ? { label: 'Move there anyway', run: () => onMoveBlock(block.id, start, end) }
        : block && free ? { label: `Move to ${dayWords(Date.parse(free.start), tz)}`, run: () => onMoveBlock(block.id, free.start, free.end) } : undefined,
    });
  }

  /** The "No study" mark on a day: study may be planned there again. */
  function allowStudy(date: ISODate) {
    const gone = input.oneOffEvents.filter((e) => isStudyFree(e) && toLocalDate(e.start, tz) === date);
    updateInput((i) => ({ ...i, oneOffEvents: i.oneOffEvents.filter((e) => !gone.some((g) => g.id === e.id)) }));
    setNotice({ tone: 'success', text: 'Study can go on that day again.', undo: () => updateInput((i) => ({ ...i, oneOffEvents: [...i.oneOffEvents, ...gone] })) });
  }

  function onDeleteBlock(blockId: string) {
    const before = schedule.blocks.find((b) => b.id === blockId);
    if (!before) return;
    setSchedule({ ...schedule, blocks: schedule.blocks.filter((b) => b.id !== blockId) });
    void track('block_moved', { kind: before.kind });
    setNotice({
      tone: 'info',
      text: `Removed ${before.title}.`,
      undo: () => {
        setSchedule({ ...schedule, blocks: [...schedule.blocks.filter((b) => b.id !== blockId), before] });
        setNotice({ tone: 'info', text: 'Brought back.' });
      },
    });
  }

  function addDraft(title: string, minutes: number) {
    setDrafts((ds) => [...ds, { id: crypto.randomUUID(), title, minutes }]);
  }
  function removeDraft(id: string) {
    setDrafts((ds) => ds.filter((d) => d.id !== id));
    if (dropStore.get()?.id === id) dropStore.set(null);
  }

  /** Where a dragged-in draft would land right now: its day, snapped start/end, and whether that's a
   * valid drop — reusing the same canPlaceAt every reschedule already goes through. */
  function draftTarget(draft: ActivityDraft, clientX: number, clientY: number, [first, last]: [number, number]): { start: ISODateTime; end: ISODateTime } | null {
    const date = dayAtX(clientX);
    if (!date) return null;
    const hours = hoursAtY(clientY, date, last - first);
    if (hours === null) return null;
    const snapped = Math.round((hours * 60) / 15) * 15; // minutes after the grid's first shown hour, snapped to 15 min
    const start = DateTime.fromISO(date, { zone: tz }).set({ hour: first }).plus({ minutes: snapped }).toUTC().toISO() as ISODateTime;
    const end = DateTime.fromISO(start, { zone: 'utc' }).plus({ minutes: draft.minutes }).toISO() as ISODateTime;
    return { start, end };
  }

  /** The target day column's own rect and where the draft's box would sit within it, for the
   * drop-target shadow — mirrors GridBlock's own shadowRect, for a drag coming from outside the grid. */
  function draftShadowRect(date: ISODate, startMinuteOfDay: number, minutes: number, [first, last]: [number, number]): { left: number; width: number; top: number; height: number } | undefined {
    const col = document.querySelector<HTMLElement>(`[data-date="${date}"]`);
    const body = col?.querySelector<HTMLElement>('[data-grid-body]');
    if (!body) return undefined;
    const rect = body.getBoundingClientRect();
    const hourPx = rect.height / (last - first);
    return { left: rect.left, width: rect.width, top: rect.top + (startMinuteOfDay / 60) * hourPx, height: Math.max((minutes / 60) * hourPx, 14) };
  }

  function onDraftDrag(id: string, info: PanInfo, event: unknown) {
    const draft = drafts.find((d) => d.id === id);
    if (!draft) return;
    // The native event's clientX/Y is always viewport-relative; info.point can be page-relative
    // (includes scroll), which would misplace both the drop target and the floating tooltip.
    const native = (event as { clientX?: number; clientY?: number } | undefined) ?? {};
    const x = typeof native.clientX === 'number' ? native.clientX : info.point.x;
    const y = typeof native.clientY === 'number' ? native.clientY : info.point.y;
    const date = dayAtX(x);
    // The grid's hour span, worked out once per pointer move (it was three times).
    const range = hourRange(days, tz, nowIso());
    const target = draftTarget(draft, x, y, range);
    if (!target || !date) return dropStore.set({ id, ok: false, reason: 'Drag it onto a day', x, y });
    const check = canPlaceAt(input, schedule, `draft:${id}`, target.start, target.end, nowIso());
    const [first] = range;
    const startMinuteOfDay = DateTime.fromISO(target.start, { zone: tz }).diff(DateTime.fromISO(date, { zone: tz }).set({ hour: first }), 'minutes').minutes;
    dropStore.set({
      id,
      ok: check.ok,
      reason: check.ok ? undefined : check.reason,
      x,
      y,
      start: target.start,
      end: target.end,
      shadow: draftShadowRect(date, startMinuteOfDay, draft.minutes, range),
    });
  }

  function onDraftDragEnd(id: string) {
    const draft = drafts.find((d) => d.id === id);
    const drop = dropStore.get();
    dropStore.set(null);
    // Reuse the target already resolved (with the correct viewport-relative coordinates) on the
    // last onDraftDrag, rather than re-resolving from this event (onDragEnd's own info.point has
    // the same page-vs-viewport ambiguity, and the drop's own state is already known-good).
    if (!draft || !drop || drop.id !== id || !drop.start || !drop.end) return;
    const target = { start: drop.start, end: drop.end };
    if (!drop.ok) {
      const free = nearestFree(input, schedule, target, nowIso());
      const sleepOnly = onlySleep(input, schedule, target, nowIso());
      setNotice({
        tone: 'info',
        text: `Not added. ${drop.reason ?? ''}`,
        instead: sleepOnly ? { label: 'Add there anyway', run: () => placeDraft(draft, target) }
          : free ? { label: `Add at ${dayWords(Date.parse(free.start), tz)}`, run: () => placeDraft(draft, free) } : undefined,
      });
      return;
    }
    placeDraft(draft, target);
  }
  function placeDraft(draft: ActivityDraft, target: { start: ISODateTime; end: ISODateTime }) {
    const block = newAdhocBlock(draft.title, target.start, target.end);
    setSchedule({ ...schedule, blocks: [...schedule.blocks, block] });
    removeDraft(draft.id);
    void track('block_moved', { kind: block.kind });
    setNotice({
      tone: 'success',
      text: `Added ${draft.title}, ${formatTimeRange(target.start, target.end, tz)}.`,
      undo: () => {
        setSchedule({ ...schedule, blocks: schedule.blocks.filter((b) => b.id !== block.id) });
        setDrafts((ds) => [...ds, draft]);
        setNotice({ tone: 'info', text: 'Removed. Back in your tray.' });
      },
    });
  }

  return (
    // Full width comes from Layout (the /week page has no max-width there), not from this wrapper.
    <div>
    <div className="space-y-3 max-lg:pb-24 lg:-mt-4">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="mr-auto flex min-w-0 items-end gap-3">
        <div className="min-w-0">
          {view === 'month' ? (
            <>
              <p className="meta flex items-center gap-2 text-brand-700">
                Month
                {monthStart.slice(0, 7) === today.slice(0, 7) ? (
                  <span className="rounded-full bg-brand-700 px-2 py-px text-[10px] font-bold tracking-wide text-white uppercase">This month</span>
                ) : null}
              </p>
              <h1 ref={titleRef} tabIndex={-1} className="nums mt-1 focus:outline-none font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink lg:text-3xl">
                {DateTime.fromISO(monthStart, { zone: tz }).toFormat('LLLL yyyy')}
              </h1>
            </>
          ) : view === 'year' ? (
            <>
              <p className="meta text-brand-700">Year</p>
              <h1 ref={titleRef} tabIndex={-1} className="nums mt-1 focus:outline-none font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink lg:text-3xl">
                {year}
              </h1>
            </>
          ) : view === 'day' ? (
            <>
              <p className="meta text-brand-700">
                {shownDay === today ? 'Today · ' : ''}Week {weekNumberOf(input, weekStartOf(shownDay, tz))}
              </p>
              <h1 ref={titleRef} tabIndex={-1} className="nums mt-1 focus:outline-none font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink lg:text-3xl">
                {DateTime.fromISO(shownDay, { zone: tz }).toFormat('cccc, LLL d', { locale: 'en-US' })}
              </h1>
            </>
          ) : (
            <>
              <p className="meta text-brand-700">
                {start === thisWeek ? 'This week · ' : start === today ? 'Next 7 days · ' : ''}{weekLabel}
              </p>
              <h1 ref={titleRef} tabIndex={-1} className="nums mt-1 focus:outline-none font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink lg:text-3xl">{formatWeekRange(start)}</h1>
            </>
          )}
        </div>
        {view === 'day' ? (
          <nav aria-label="Days" className="flex h-11 shrink-0 items-stretch overflow-hidden rounded-control border border-line bg-paper-raised lg:h-9">
            <button type="button" aria-label="Previous day" disabled={shownDay <= firstDay} onClick={() => stepDay(-1)} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} className="rotate-180" />
            </button>
            {shownDay === today ? (
              <span aria-hidden="true" className="w-px bg-line" />
            ) : (
              <button type="button" onClick={() => {
                  setStart(startFor(today));
                  setDayPick(today);
                  titleRef.current?.focus();
                }}
                className={`${NAV_BUTTON} border-x border-line px-3 text-sm font-semibold text-brand-700`}>
                Today
              </button>
            )}
            <button type="button" aria-label="Next day" disabled={shownDay >= lastDay} onClick={() => stepDay(1)} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} />
            </button>
          </nav>
        ) : view === 'week' ? (
          <nav aria-label="Weeks" className="flex h-11 shrink-0 items-stretch overflow-hidden rounded-control border border-line bg-paper-raised lg:h-9">
            <button type="button" aria-label="Previous week" disabled={index <= 0} onClick={() => stepWeek(-1)} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} className="rotate-180" />
            </button>
            {start === home ? (
              <span aria-hidden="true" className="w-px bg-line" />
            ) : (
              <button type="button" onClick={() => {
                  setStart(home);
                  // The button goes away on the current week: keep focus on the page, not <body>.
                  titleRef.current?.focus();
                }}
                className={`${NAV_BUTTON} border-x border-line px-3 text-sm font-semibold text-brand-700`}>
                Today
              </button>
            )}
            <button type="button" aria-label="Next week" disabled={index < 0 || index >= weeks.length - 1} onClick={() => stepWeek(1)} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} />
            </button>
          </nav>
        ) : view === 'month' ? (
          <nav aria-label="Months" className="flex h-11 shrink-0 items-stretch overflow-hidden rounded-control border border-line bg-paper-raised lg:h-9">
            <button type="button" aria-label="Previous month" disabled={monthIndex <= 0} onClick={() => setMonthStart(months[monthIndex - 1])} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} className="rotate-180" />
            </button>
            <button type="button" onClick={() => setMonthStart(defaultMonth(input, today, tz))} className={`${NAV_BUTTON} border-x border-line px-3 text-sm font-semibold text-brand-700`}>
              Today
            </button>
            <button type="button" aria-label="Next month" disabled={monthIndex < 0 || monthIndex >= months.length - 1} onClick={() => setMonthStart(months[monthIndex + 1])} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} />
            </button>
          </nav>
        ) : (
          <nav aria-label="Years" className="flex h-11 shrink-0 items-stretch overflow-hidden rounded-control border border-line bg-paper-raised lg:h-9">
            <button type="button" aria-label="Previous year" disabled={yearIndex <= 0} onClick={() => setYear(years[yearIndex - 1])} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} className="rotate-180" />
            </button>
            <button type="button" aria-label="Next year" disabled={yearIndex < 0 || yearIndex >= years.length - 1} onClick={() => setYear(years[yearIndex + 1])} className={NAV_BUTTON}>
              <Icon name="chevron-right" size={18} />
            </button>
          </nav>
        )}
        </div>
        {/* Two quiet notes, only when they apply: one row under the title on a phone. */}
        {(view === 'week' || view === 'day') && (estimated || unplaced > 0) ? (
          <div className="order-last flex w-full flex-col gap-2 lg:order-none lg:w-auto lg:flex-row">
            {estimated ? (
              <button type="button" onClick={() => sheet.current?.openKind('confirm_week_shifts')} className={`${NOTE} w-full justify-between lg:w-auto`}>
                <span className="rounded-[4px] border border-dashed border-load-work-edge px-1 text-[11px] font-semibold text-ink">est.</span>
                <span>Shifts are estimates</span>
                <span className="font-bold text-brand-700">Confirm</span>
              </button>
            ) : null}
            {unplaced > 0 ? (
              // Louder than the "est." note beside it: unplaced hours are the more urgent of the two.
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setRoomOpen(true)}
                className="inline-flex min-h-9 w-full shrink-0 items-center justify-between gap-1.5 rounded-full border border-over-line bg-over-bg px-3 text-[13px] font-semibold text-ink transition-colors hover:brightness-95 lg:w-auto"
              >
                <Icon name="alert" size={14} className="text-over" />
                <span className="nums">{formatHours(unplaced)} not placed this term</span>
                <span className="font-bold text-over">Make room</span>
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAddFor(view === 'day' ? shownDay : view === 'month' && !monthStart.startsWith(today.slice(0, 7)) ? monthStart : today)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand-700 px-4 text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_var(--color-brand-700)] transition-all hover:-translate-y-px hover:bg-brand-800 active:translate-y-0 lg:h-9"
        >
          <Icon name="plus" size={15} />
          Add
        </button>
        <div role="group" aria-label="View" className="flex h-11 shrink-0 rounded-full bg-paper-sunk p-1 lg:h-9">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={`min-h-9 rounded-full px-3 text-[13px] font-semibold transition-colors lg:min-h-7 lg:px-3 lg:text-xs ${
                view === id ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        </div>
      </header>
      {view === 'month' ? (
        <MonthView input={input} schedule={schedule} monthStart={monthStart} today={today} tz={tz} onOpenDay={openDay} onAddDay={setAddFor} />
      ) : view === 'year' ? (
        <YearView input={input} schedule={schedule} year={year} today={today} tz={tz} onOpenMonth={openMonth} onOpenDay={openDay} />
      ) : (
        <>
      {breaks ? <p className="-mt-3 text-sm text-ink-soft">{breaks === shownWeeks.length ? 'Break week: no classes.' : 'Some of these days are in a break week, with no classes.'}</p> : null}
      {/* Off on desktop so the calendar gets the room (the nav's "Something came up" covers it there). */}
      <div className="lg:hidden">
        <TellJuggle input={input} onChange={(change) => sheet.current?.open(change)} />
      </div>
      <SomethingCameUp
        ref={sheet}
        weekStart={weekStartOf(start, tz)}
        rosterWeek={rosterWeek}
        onApplied={() => setNotice(null)}
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 h-12 rounded-full! px-4! shadow-float lg:hidden"
      />

      {/* Undo stays offered only while the plan is still exactly the one applied. */}
      {beforeRoom && schedule === beforeRoom.after ? (
        <Banner
          tone="success"
          title="Room made. Your plan is updated."
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                updateState((s) => ({ ...s, input: beforeRoom.input, schedule: beforeRoom.schedule }));
                setBeforeRoom(null);
                setNotice({ tone: 'info', text: 'Back to your previous plan.' });
              }}
            >
              Undo
            </Button>
          }
        />
      ) : null}

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="relative focus:outline-none">
          {notice.tone === 'success' ? (
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-6 z-10 h-0 w-0">
              <Celebrate burst={cheer} />
            </span>
          ) : null}
          <Banner
            tone={notice.tone}
            onDismiss={() => setNotice(null)}
            action={
              notice.undo ? (
                <Button size="sm" variant="secondary" onClick={notice.undo}>
                  Undo
                </Button>
              ) : notice.instead ? (
                <Button size="sm" onClick={notice.instead.run}>
                  {notice.instead.label}
                </Button>
              ) : undefined
            }
          >
            {notice.text}
          </Banner>
        </div>
      ) : null}

      {pending ? (
        <RebalanceCard
          input={input}
          goals={input.goals}
          result={pending.result}
          change={remembered?.change ?? null}
          summary={remembered?.summary ?? null}
          explanation={pending.explanation}
          canUndo={canUndo}
          onExplained={setRebalanceExplanation}
          onAccept={() => {
            acceptRebalance();
            setNotice({ tone: 'success', text: 'Plan updated.' });
            setCheer((n) => n + 1);
          }}
          onUndo={() => {
            undoRebalance();
            setNotice({ tone: 'info', text: 'Back to your previous plan.' });
          }}
          onEdit={
            remembered && !hasForm(remembered.change)
              ? null
              : () => {
                  const change = remembered?.change;
                  if (!change) return;
                  undoRebalance();
                  setNotice(null);
                  sheet.current?.open(change);
                }
          }
        />
      ) : null}

      {pending ? (
        <p className="text-sm text-ink-soft">
          Blocks marked <span className="font-medium text-brand-800">Moved</span> or <span className="font-medium text-brand-800">New</span>{' '}
          changed with this update. Pinning is paused until you accept or undo it.
        </p>
      ) : null}

      {/* A cool grey frame behind the panel and the grid, so the white cards stand off the white page. */}
      <div className="flex items-start gap-3 lg:rounded-[20px] lg:bg-tray lg:p-3">
        <WeekSidebar
          input={input}
          schedule={schedule}
          days={days}
          monthStart={sidebarMonth ?? (DateTime.fromISO(start, { zone: tz }).startOf('month').toISODate() as ISODate)}
          onMonthChange={setSidebarMonth}
          focusDay={view === 'day' ? shownDay : undefined}
          today={today}
          now={nowIso()}
          tz={tz}
          onOpenDay={(date) => {
            setStart(startFor(date));
            setDayPick(date);
            setSidebarMonth(null);
            if (view !== 'week' && view !== 'day') setView('week');
          }}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <MoveList
            tz={tz}
            onShow={(move) => {
              const date = toLocalDate((move.to[0] ?? move.from[0]).start, tz);
              setStart(startFor(date));
              setDayPick(date);
            }}
          />
          <WeekTimetable
            input={input}
            schedule={schedule}
            days={days}
            tz={tz}
            today={today}
            movedFrom={movedFrom}
            addedIds={addedIds}
            pinDisabled={!!pending}
            onTogglePin={togglePin}
            editing={editing}
            onMoveBlock={pending ? undefined : onMoveBlock}
            onDeleteBlock={pending ? undefined : onDeleteBlock}
            forceDay={view === 'day'}
            day={shownDay}
            onDay={setDayPick}
            toolbar={
              <button
                type="button"
                aria-pressed={editing}
                onClick={() => {
                  setEditing((e) => !e);
                  // Leaving Rearrange locks everything again.
                  setUnlocked(new Set());
                }}
                className={`hidden min-h-8 shrink-0 items-center gap-1.5 rounded-control border px-3 text-[13px] font-semibold transition-colors lg:flex ${
                  editing ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink-soft hover:border-brand-300'
                }`}
                title={editing ? 'Done rearranging: blocks go back to click-to-open' : 'Drag study blocks to a new time'}
              >
                {editing ? <Icon name="check" size={14} /> : <Icon name="compare" size={14} />}
                {editing ? 'Done' : 'Rearrange'}
              </button>
            }
            onAddHere={() => sheet.current?.openKind('add_event')}
            unlocked={unlocked}
            onRefused={onRefused}
            onAllowStudy={pending ? undefined : allowStudy}
            onDropItem={(it, start, end) => {
              const st = DateTime.fromISO(start, { zone: tz });
              const values = { title: it.title, date: st.toISODate() as ISODate, start: st.toFormat('HH:mm'), end: DateTime.fromISO(end, { zone: tz }).toFormat('HH:mm') };
              if (it.kind === 'class') {
                // A class still gets its review (before → after) before anything is saved.
                setDropped(values);
                setEditItem(it);
              } else saveEdit(it, values);
            }}
            onEditItem={
              pending
                ? undefined
                : (it) => {
                    // Exam sittings show as events but come from the syllabus: they're edited as deadlines, not here.
                    if (it.kind === 'event' && !input.oneOffEvents.some((e) => `event:${e.id}` === it.id)) return;
                    setEditItem(it);
                  }
            }
          />
        </div>
        {editing && !pending ? (
          <ActivityTray drafts={drafts} onAdd={addDraft} onRemove={removeDraft} onDrag={onDraftDrag} onDragEnd={onDraftDragEnd} />
        ) : null}
      </div>

      <DraftGhost store={dropStore} drafts={drafts} tz={tz} />
        </>
      )}

      {/* Month and year have no banner row: confirm there as a toast so Undo is still one tap away. */}
      {notice && (view === 'month' || view === 'year') ? (
        <div className="fixed bottom-24 left-1/2 z-[450] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 animate-page shadow-[0_18px_40px_-16px_rgb(15_16_19/0.4)] lg:bottom-8">
          <Banner
            tone={notice.tone}
            onDismiss={() => setNotice(null)}
            action={notice.undo ? <Button size="sm" variant="secondary" onClick={notice.undo}>Undo</Button> : undefined}
          >
            {notice.text}
          </Banner>
        </div>
      ) : null}

      {editing_ ? (
        <EditItem
          item={editing_}
          check={(v) => editProblem(input, schedule, editing_, v, tz, nowIso())}
          tz={tz}
          initial={dropped ?? undefined}
          onDragInstead={
            wideScreen && editing_.kind === 'class'
              ? () => {
                  const it = editing_;
                  setUnlocked((u) => new Set([...u, it.id]));
                  setEditing(true);
                  setEditItem(null);
                  setNotice({ tone: 'info', text: `${it.title} is unlocked. Drag it to a new time; you'll confirm before it's saved.` });
                }
              : undefined
          }
          onSave={(v) => saveEdit(editing_, v)}
          onRemove={editing_.kind === 'event' && editing_.id.startsWith('event:') && input.oneOffEvents.some((e) => `event:${e.id}` === editing_.id) ? () => saveEdit(editing_, null) : undefined}
          onClose={() => {
            setEditItem(null);
            setDropped(null);
          }}
        />
      ) : null}

      {addFor ? <AddTask input={input} date={addFor} tz={tz} onAdd={addTask} onClose={() => setAddFor(null)} /> : null}

      {roomOpen ? (
        <MakeRoom
          input={input}
          schedule={schedule}
          paused={!!pending}
          onLocks={(next) => updateInput(() => next)}
          onApply={(plan) => {
            setBeforeRoom({ input, schedule, after: plan.schedule });
            updateState((s) => ({ ...s, input: plan.input, schedule: plan.schedule }));
            setRoomOpen(false);
          }}
          onClose={() => setRoomOpen(false)}
        />
      ) : null}

      <div className="empty:hidden">
        <UnplacedCard input={input} schedule={schedule} weekStart={start} />
      </div>
    </div>
    </div>
  );
}
