/**
 * "See fixes → Apply" for the Crunch Radar: turns a `FixSuggestion` into pinned study blocks in the
 * target (earlier) week, without any scheduling maths beyond "find a free slot".
 *
 * How Apply works (documented in the Radar page too):
 * 1. Pick the chunks to move: this task's unpinned, unfinished future blocks inside the red week
 *    (latest first), then its unplaced chunks (ids `<taskId>#<n>` per the scheduler contract),
 *    then its blocks after the red week, until `fix.hoursMoved` is covered.
 * 2. Find free time for each chunk in the target week, on a 30-minute grid, inside preferred study
 *    hours, never overlapping sleep, classes, shifts, protected time, one-off events or other blocks,
 *    and within `maxFlexHoursPerDay` and 2 chunks of one task per day.
 * 3. The moved chunks keep their ids (so the scheduler counts them as placed) and become `pinned`.
 *    Every other current block is locked too, so nothing else moves. The caller rebuilds with
 *    `buildPlanSchedule(input, { from: now, locked })`, which may use the freed time for unplaced work.
 *
 * Pure: never mutates its inputs.
 */
import { DateTime } from 'luxon';
import type { FixSuggestion, ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, Weekday, WeeklySlot } from '../../types';

const DAY_OFFSET: Record<Weekday, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };
const GRID_MIN = 30;
const MAX_CHUNKS_PER_TASK_PER_DAY = 2;
const EPS = 1e-6;

type Interval = [number, number]; // epoch ms, [start, end)

export interface FixPlan {
  /** The moved chunks, now pinned in the target week. */
  moved: PlanBlock[];
  /** Everything to pass as `locked` when rebuilding (all current blocks, with the moved ones replaced). */
  locked: PlanBlock[];
  /** Hours actually moved (may be less than suggested if the target week fills up). */
  hoursMoved: number;
}

export type FixPlanResult = { ok: true; plan: FixPlan } | { ok: false; reason: string };

/** A suggestion is actionable only when it names a task, some hours and a different target week. */
export function isActionableFix(fix: FixSuggestion): boolean {
  return fix.taskId !== '' && fix.hoursMoved > 0 && fix.toWeekStart !== fix.weekStart;
}

/** Stable key for one suggestion (used for per-fix UI state). */
export function fixKey(fix: FixSuggestion): string {
  return `${fix.weekStart}|${fix.taskId}|${fix.toWeekStart}`;
}

function ms(value: ISODateTime): number {
  return DateTime.fromISO(value).toMillis();
}

function hoursOf(b: { start: ISODateTime; end: ISODateTime }): number {
  return (ms(b.end) - ms(b.start)) / 3_600_000;
}

function iso(dt: DateTime): ISODateTime {
  return dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
}

function weekRange(weekStart: ISODate, tz: string): [DateTime, DateTime] {
  const start = DateTime.fromISO(weekStart, { zone: tz }).startOf('day');
  return [start, start.plus({ weeks: 1 })];
}

/** [start, end) of a local wall-clock slot on `date`; an end at or before the start runs past midnight. */
function wallInterval(date: DateTime, start: string, end: string, tz: string): [DateTime, DateTime] {
  const d = date.toISODate();
  const s = DateTime.fromISO(`${d}T${start}`, { zone: tz });
  let e = DateTime.fromISO(`${d}T${end}`, { zone: tz });
  if (e <= s) e = DateTime.fromISO(`${date.plus({ days: 1 }).toISODate()}T${end}`, { zone: tz });
  return [s, e];
}

function slotRuns(slot: WeeklySlot, weekNumber: number): boolean {
  return slot.recurrence !== 'biweekly' || weekNumber % 2 === 1;
}

function slotInterval(slot: WeeklySlot, weekStart: DateTime, tz: string): Interval {
  const [s, e] = wallInterval(weekStart.plus({ days: DAY_OFFSET[slot.day] }), slot.start, slot.end, tz);
  return [s.toMillis(), e.toMillis()];
}

function overlaps(list: Interval[], s: number, e: number): boolean {
  return list.some(([a, b]) => s < b && a < e);
}

/** Busy time in the target week (plus the night before), excluding the blocks being moved. */
function busyIntervals(
  input: PlannerInput,
  schedule: ScheduleResult,
  movingIds: Set<string>,
  ws: DateTime,
  we: DateTime,
  weekNumber: number,
  tz: string,
): Interval[] {
  const busy: Interval[] = [];
  const p = input.profile;
  // Sleep, every night that touches the week.
  for (let day = ws.minus({ days: 1 }); day < we; day = day.plus({ days: 1 })) {
    const [s, e] = wallInterval(day, p.sleepStart, p.sleepEnd, tz);
    busy.push([s.toMillis(), e.toMillis()]);
  }
  const weekStartIso = ws.toISODate() ?? '';
  if (!input.breakWeeks.includes(weekStartIso)) {
    for (const c of input.courses) {
      for (const m of c.classMeetings) if (slotRuns(m, weekNumber)) busy.push(slotInterval(m, ws, tz));
    }
  }
  for (const b of input.protectedBlocks) if (slotRuns(b, weekNumber)) busy.push(slotInterval(b, ws, tz));
  // Shifts: that week's confirmed roster if there is one, otherwise the usual pattern; listed shifts always count.
  const listed = input.shifts.filter((s) => {
    const t = ms(s.start);
    return t >= ws.toMillis() && t < we.toMillis();
  });
  for (const s of listed) busy.push([ms(s.start), ms(s.end)]);
  if (!listed.some((s) => s.confirmed)) {
    for (const pattern of input.shiftPatterns) busy.push(slotInterval(pattern, ws, tz));
  }
  for (const e of input.oneOffEvents) busy.push([ms(e.start), ms(e.end)]);
  for (const b of schedule.blocks) if (!movingIds.has(b.id)) busy.push([ms(b.start), ms(b.end)]);
  return busy;
}

function blockKind(taskId: string): PlanBlock['kind'] {
  if (taskId.startsWith('app:')) return 'application';
  if (taskId.startsWith('buffer:')) return 'buffer';
  return 'study';
}

/** Chunks to move, in priority order (see the file comment). */
function chooseChunks(schedule: ScheduleResult, fix: FixSuggestion, now: number, rs: DateTime, re: DateTime, te: DateTime): PlanBlock[] {
  const own = schedule.blocks.filter((b) => b.taskId === fix.taskId);
  const movable = own
    .filter((b) => !b.pinned && !b.done && ms(b.start) >= now && ms(b.start) >= te.toMillis())
    .sort((a, b) => ms(b.start) - ms(a.start));
  const inRed = movable.filter((b) => ms(b.start) >= rs.toMillis() && ms(b.start) < re.toMillis());
  const afterRed = movable.filter((b) => ms(b.start) >= re.toMillis());

  const picked: PlanBlock[] = [];
  let hours = 0;
  const take = (b: PlanBlock) => {
    if (hours >= fix.hoursMoved - EPS) return;
    picked.push(b);
    hours += hoursOf(b);
  };
  inRed.forEach(take);

  // Unplaced chunks of the same task (1 h each, ids `<taskId>#<n>` that aren't in the plan).
  const unplaced = schedule.unplaced.find((u) => u.taskId === fix.taskId);
  if (unplaced && hours < fix.hoursMoved - EPS) {
    const used = new Set(own.map((b) => b.id));
    let left = Math.ceil(unplaced.hours - EPS);
    for (let n = 1; left > 0 && hours < fix.hoursMoved - EPS && n < 1000; n++) {
      const id = `${fix.taskId}#${n}`;
      if (used.has(id)) continue;
      take({
        id,
        taskId: fix.taskId,
        title: unplaced.title,
        kind: blockKind(fix.taskId),
        start: iso(DateTime.fromMillis(now)),
        end: iso(DateTime.fromMillis(now).plus({ hours: 1 })),
        pinned: false,
        done: false,
      });
      left -= 1;
    }
  }
  afterRed.forEach(take);
  return picked;
}

/**
 * Plans moving `fix.hoursMoved` hours of `fix.taskId` into the target week as pinned blocks.
 * `targetWeekNumber` is the target week's `WeekLoad.weekNumber` (biweekly slots run in odd weeks).
 */
export function planFixMove(
  input: PlannerInput,
  schedule: ScheduleResult,
  fix: FixSuggestion,
  opts: { now: ISODateTime; targetWeekNumber: number; targetWeekLabel?: string },
): FixPlanResult {
  const tz = input.profile.timezone || 'America/Edmonton';
  const label = opts.targetWeekLabel ?? 'that week';
  if (!isActionableFix(fix)) return { ok: false, reason: 'This suggestion has nothing to move.' };

  const now = DateTime.fromISO(opts.now);
  const [ts, te] = weekRange(fix.toWeekStart, tz);
  const [rs, re] = weekRange(fix.weekStart, tz);
  // Earliest start: the next half hour from now, never before the target week.
  const nextHalfHour = now.setZone(tz).startOf('hour').plus({ minutes: now.setZone(tz).minute < GRID_MIN ? GRID_MIN : 60 });
  const earliest = DateTime.max(ts, nextHalfHour);
  if (earliest >= te) return { ok: false, reason: `${label} has already passed, so this prep can't move there.` };

  const chunks = chooseChunks(schedule, fix, now.toMillis(), rs, re, te);
  if (chunks.length === 0) {
    return { ok: false, reason: "This prep is already planned earlier or done, so there's nothing left to move." };
  }

  const movingIds = new Set(chunks.map((c) => c.id));
  const busy = busyIntervals(input, schedule, movingIds, ts, te, opts.targetWeekNumber, tz);

  // Hours already planned per local day, and chunks of this task per day.
  const perDay = new Map<string, number>();
  const perTaskDay = new Map<string, number>();
  const dayOf = (t: number) => DateTime.fromMillis(t, { zone: tz }).toISODate() ?? '';
  for (const b of schedule.blocks) {
    if (movingIds.has(b.id)) continue;
    const key = dayOf(ms(b.start));
    perDay.set(key, (perDay.get(key) ?? 0) + hoursOf(b));
    if (b.taskId === fix.taskId) perTaskDay.set(key, (perTaskDay.get(key) ?? 0) + 1);
  }

  const p = input.profile;
  const moved: PlanBlock[] = [];
  for (const chunk of chunks) {
    const durMin = Math.max(GRID_MIN, Math.round(hoursOf(chunk) * 60));
    let placed: PlanBlock | null = null;
    for (let day = ts; day < te && !placed; day = day.plus({ days: 1 })) {
      const key = day.toISODate() ?? '';
      if ((perDay.get(key) ?? 0) + durMin / 60 > p.maxFlexHoursPerDay + EPS) continue;
      if ((perTaskDay.get(key) ?? 0) >= MAX_CHUNKS_PER_TASK_PER_DAY) continue;
      const [winStart, winEnd] = wallInterval(day, p.preferredStudyStart, p.preferredStudyEnd, tz);
      // Align the first candidate to the half-hour grid.
      let s = winStart.startOf('hour').plus({ minutes: winStart.minute > 0 ? (winStart.minute <= GRID_MIN ? GRID_MIN : 60) : 0 });
      for (; s.plus({ minutes: durMin }) <= winEnd; s = s.plus({ minutes: GRID_MIN })) {
        const e = s.plus({ minutes: durMin });
        if (s < earliest || e > te) continue;
        if (overlaps(busy, s.toMillis(), e.toMillis())) continue;
        placed = { ...chunk, start: iso(s), end: iso(e), pinned: true, done: false };
        busy.push([s.toMillis(), e.toMillis()]);
        perDay.set(key, (perDay.get(key) ?? 0) + durMin / 60);
        perTaskDay.set(key, (perTaskDay.get(key) ?? 0) + 1);
        break;
      }
    }
    if (placed) moved.push(placed);
  }

  if (moved.length === 0) {
    return { ok: false, reason: `${label} has no free study time left for this. See the options on This week.` };
  }

  const movedById = new Map(moved.map((b) => [b.id, b]));
  const existingIds = new Set(schedule.blocks.map((b) => b.id));
  const locked = [
    ...schedule.blocks.map((b) => movedById.get(b.id) ?? b),
    ...moved.filter((b) => !existingIds.has(b.id)),
  ];
  const hoursMoved = Math.round(moved.reduce((s, b) => s + hoursOf(b), 0) * 10) / 10;
  return { ok: true, plan: { moved, locked, hoursMoved } };
}

/** Hours of `taskId` already pinned in the week starting `weekStart` (shows a fix as applied). */
export function pinnedHoursInWeek(schedule: ScheduleResult | null, taskId: string, weekStart: ISODate, tz: string): number {
  if (!schedule || !taskId) return 0;
  const [ws, we] = weekRange(weekStart, tz);
  return schedule.blocks
    .filter((b) => b.taskId === taskId && b.pinned && ms(b.start) >= ws.toMillis() && ms(b.start) < we.toMillis())
    .reduce((s, b) => s + hoursOf(b), 0);
}

/** True when every moved block made it into the rebuilt schedule, pinned and at the same time. */
export function movedBlocksKept(next: ScheduleResult, moved: PlanBlock[]): boolean {
  const byId = new Map(next.blocks.map((b) => [b.id, b]));
  return moved.every((m) => {
    const b = byId.get(m.id);
    return !!b && b.pinned && b.start === m.start && b.end === m.end;
  });
}
