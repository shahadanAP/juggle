// The full scheduler (PRD Appendix B): a 30-minute grid, least slack first, a break after two blocks
// in a row, and every hour that doesn't fit reported as unplaced. Locked blocks never move.
import type { ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, UnplacedItem } from '../types/index.js';
import type { Interval } from './busy.js';
import { carryTasks } from './carryover.js';
import { usefulUntil, weekIsFull } from './catchUp.js';
import { chunkSizes, GRID_MIN, gridMinutes } from './chunks.js';
import { finishBy } from './collisions.js';
import { dayLimit } from './limits.js';
import { crowdsGroup, nameSessions, type StudyRules } from './methods.js';
import { blocksOfTaskOn, freeRun, lowerBound, needsBreak, needsLongBreak, newGrid, reserve, type Grid, type LongBreak } from './grid.js';
import { rankedOptions } from './options.js';
import { rulesOf } from './rules.js';
import { handledHours } from './progress.js';
import { bySlack, chunksFor, type Chunk } from './slack.js';
import { studySlots } from './slots.js';
import { byDeadline, schedulerTasks, type SchedulerTask } from './tasks.js';
import { deadlineText, instantMs, localDateOf, toIso, zoneOf } from './time.js';
import { isFlexible, tierOf } from './weights.js';

const MAX_PER_TASK_PER_DAY = 2;
/** Ends the title of a block placed after its work was due. */
export const CATCH_UP = ' (catch-up)';
const EPS = 1e-6;

export interface Rules {
  earliestMs: number;
  dueMs: number;
  maxDayHours: (date: ISODate) => number; // the study limit, which a week's changes may raise
  spread: boolean; // at most a few blocks of one task per day
  perDay?: number; // how many "a few" is (default 2)
  avoid?: (span: Interval) => boolean; // places to pass over while there is room elsewhere
  longBreak?: LongBreak;
}

/** The earliest place for a block that keeps every rule, or null. */
export function findSpot(grid: Grid, chunk: Chunk, rules: Rules): { date: ISODate; span: Interval } | null {
  const cells = chunk.minutes / grid.stepMin;
  const hours = chunk.minutes / 60;
  const lengthMs = chunk.minutes * 60_000;
  const perDay = rules.perDay ?? MAX_PER_TASK_PER_DAY;
  // The grid doesn't change during a search, so whether a day still has room is worked out once per
  // day (cells are in time order, so a day's cells come together).
  let day: ISODate | null = null;
  let dayHasRoom = false;
  for (let i = lowerBound(grid.cells, rules.earliestMs, (c) => c.startMs); i < grid.cells.length; i++) {
    const { date, startMs } = grid.cells[i];
    if (startMs + lengthMs > rules.dueMs) break;
    if (grid.taken[i]) continue;
    if (date !== day) {
      day = date;
      dayHasRoom =
        !((grid.dayHours.get(date) ?? 0) + hours > rules.maxDayHours(date) + EPS) && !(rules.spread && blocksOfTaskOn(grid, chunk.task.id, date) >= perDay);
    }
    if (!dayHasRoom) continue;
    const span = freeRun(grid, i, cells);
    if (!span || span.endMs > rules.dueMs || needsBreak(grid.spans, span) || rules.avoid?.(span)) continue;
    if (!rules.longBreak || !needsLongBreak(grid.spans, span, rules.longBreak)) return { date, span };
  }
  return null;
}

/** The plan so far: the grid, the blocks on it and the ids in use. */
export interface Draft {
  grid: Grid;
  blocks: PlanBlock[];
  ids: Set<string>;
}

/** Sets up the grid with the locked blocks already on it, exactly as they are. */
export function startDraft(input: PlannerInput, fromMs: number, untilMs: number, locked: PlanBlock[], realistic = false): Draft {
  // A realistic day has edges on the quarter hour (travel, changeovers), so its grid is finer.
  const step = realistic ? GRID_MIN / 2 : GRID_MIN;
  const draft: Draft = { grid: newGrid(studySlots(input, fromMs, untilMs, step, realistic), step), blocks: [], ids: new Set() };
  for (const block of locked) {
    if (draft.ids.has(block.id)) continue;
    draft.ids.add(block.id);
    draft.blocks.push({ ...block });
    const span = { startMs: instantMs(block.start), endMs: instantMs(block.end) };
    reserve(draft.grid, block.taskId, localDateOf(block.start, zoneOf(input)), span);
  }
  return draft;
}

/**
 * Every block still to place, least slack first. Hours already handled by locked blocks are left out.
 * `ends` says when each task's work must end; flexible work that may catch up later is given its
 * later end, so work with a nearer hard deadline chooses before it.
 */
export function chunksToPlace(
  input: PlannerInput,
  draft: Draft,
  tasks: SchedulerTask[],
  from: ISODateTime,
  carried: ReadonlySet<string>,
  chunkMin?: number,
  ends: ReadonlyMap<string, number> = finishBy(input, tasks, instantMs(from)),
): Chunk[] {
  const free = draft.grid.cells.filter((_, i) => !draft.grid.taken[i]);
  const kept = [...draft.blocks];
  return tasks
    .flatMap((task) => {
      const handled = handledHours(input, kept, task.id, instantMs(from), carried);
      const minutes = gridMinutes(gridMinutes(task.hours) / 60 - handled);
      return chunksFor(free, task, chunkSizes(minutes, chunkMin ?? task.chunkMin), ends.get(task.id) ?? task.dueMs, draft.grid.stepMin);
    })
    .sort(bySlack);
}

export const tasksFrom = (input: PlannerInput, fromMs: number) =>
  schedulerTasks(input).filter((t) => t.dueMs > fromMs);

function nextId(ids: Set<string>, taskId: string): string {
  let n = 1;
  while (ids.has(`${taskId}#${n}`)) n += 1;
  ids.add(`${taskId}#${n}`);
  return `${taskId}#${n}`;
}

/**
 * Places each block in turn, least slack first, trying each set of rules until one fits, so the most
 * urgent work always chooses first. Returns the blocks that didn't fit.
 */
function placeAll(draft: Draft, chunks: Chunk[], tries: ((task: SchedulerTask) => Rules)[]): Chunk[] {
  return chunks.filter((chunk) => {
    let spot = null;
    for (const rulesFor of tries) if (!spot) spot = findSpot(draft.grid, chunk, rulesFor(chunk.task));
    if (!spot) return true;
    reserve(draft.grid, chunk.task.id, spot.date, spot.span);
    const { task } = chunk;
    const [start, end] = [toIso(spot.span.startMs), toIso(spot.span.endMs)];
    const block = { id: nextId(draft.ids, task.id), taskId: task.id, title: task.title, kind: task.kind };
    draft.blocks.push({ ...block, start, end, pinned: false, done: false });
    return false;
  });
}

/** One entry per task for the minutes that didn't fit, in deadline order. */
function unplacedFrom(left: Chunk[], tasks: SchedulerTask[], zone: string): UnplacedItem[] {
  const minutes = new Map<string, number>();
  for (const c of left) minutes.set(c.task.id, (minutes.get(c.task.id) ?? 0) + c.minutes);
  return tasks.flatMap((t) => {
    const m = minutes.get(t.id);
    if (!m) return [];
    return [{ taskId: t.id, title: t.title, hours: m / 60, reason: `No free study time before ${deadlineText(t.dueMs, zone)}` }];
  });
}

/** Newly placed blocks that end after their work was due say so in their title. */
function markCatchUp(blocks: PlanBlock[], kept: ReadonlySet<string>, tasks: SchedulerTask[]): void {
  const due = new Map(tasks.map((t) => [t.id, t.dueMs]));
  for (const b of blocks) {
    if (!kept.has(b.id) && instantMs(b.end) > (due.get(b.taskId) ?? Infinity)) b.title = `${b.title}${CATCH_UP}`;
  }
}

const byStart = (a: PlanBlock, b: PlanBlock) =>
  instantMs(a.start) - instantMs(b.start) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function buildSchedule(
  input: PlannerInput,
  /**
   * `catchUp`: reading and recruiting time may move later, while still useful, rather than go unplaced.
   * `realistic`: study keeps out of travel, rest, meals and free time, with a long break after a long stretch.
   */
  opts: { from: ISODateTime; locked?: PlanBlock[]; method?: StudyRules; catchUp?: boolean; realistic?: boolean },
): ScheduleResult {
  const method = opts.method ?? {};
  const catchUp = opts.catchUp ?? method.catchUp ?? false;
  const realistic = opts.realistic ?? method.realistic ?? false;
  const fromMs = instantMs(opts.from);
  const locked = opts.locked ?? [];
  const carry = carryTasks(input, locked, fromMs);
  const tasks = [...tasksFrom(input, fromMs), ...carry.tasks.filter((t) => t.dueMs > fromMs)].sort(byDeadline);
  const zone = zoneOf(input);
  // When flexible work may run late, it has until it stops being useful.
  const lastEnd = new Map(tasks.map((t) => [t.id, catchUp ? usefulUntil(input, t) : t.dueMs]));
  const untilMs = Math.max(fromMs, ...lastEnd.values());
  const draft = startDraft(input, fromMs, untilMs, locked, realistic);
  const day = rulesOf(input);
  const longBreak = realistic ? { maxMs: day.longRunH * 3_600_000, breakMs: day.longBreakMin * 60_000 } : undefined;
  const kept = new Set(draft.ids);
  const maxDayHours = dayLimit(input);
  const ends = finishBy(input, tasks, fromMs);
  const rules = (spread: boolean, start: (t: SchedulerTask) => number, early = true, mix = false) => (t: SchedulerTask) => ({
    earliestMs: Math.max(fromMs, start(t)),
    dueMs: early ? (ends.get(t.id) ?? t.dueMs) : t.dueMs,
    maxDayHours,
    spread,
    perDay: method.perTaskPerDay,
    avoid: mix ? (span: Interval) => crowdsGroup(input, draft.blocks, t.id, span) : undefined,
    longBreak,
  });
  const window = (t: SchedulerTask) => (method.startEarly ? t.extendedStartMs : t.windowStartMs);
  // No room in the window: pull forward up to two lead windows, then allow more than two blocks of a
  // task a day, then use a crowded due day itself rather than leave hours unplaced. A method's own
  // preference (mixing courses) is tried first and given up before any hour is left out.
  // Least slack, counting the longer time flexible work has; ties go to deadline work.
  const slackEnds = new Map(tasks.map((t) => [t.id, catchUp && isFlexible(t.id) ? (lastEnd.get(t.id) as number) : (ends.get(t.id) ?? t.dueMs)]));
  const chunks = chunksToPlace(input, draft, tasks, opts.from, carry.carried, method.chunkMin, slackEnds);
  if (catchUp) chunks.sort((a, b) => a.latestStartMs - b.latestStartMs || tierOf(a.task.id) - tierOf(b.task.id) || bySlack(a, b));
  const dueOf = new Map(tasks.map((t) => [t.id, t.dueMs]));
  // Catching up never loads a week with more than one extra week of a course's reading.
  const later = (t: SchedulerTask) => ({
    ...rules(false, (x) => x.extendedStartMs)(t),
    dueMs: lastEnd.get(t.id) as number,
    avoid: (span: Interval) => weekIsFull(input, draft.blocks, dueOf, t, span.startMs, (span.endMs - span.startMs) / 3_600_000),
  });
  const left = placeAll(draft, chunks, [
    ...(method.interleave ? [rules(true, window, true, true)] : []),
    rules(true, window),
    rules(true, (t) => t.extendedStartMs),
    rules(false, (t) => t.extendedStartMs),
    rules(false, (t) => t.extendedStartMs, false),
    ...(catchUp ? [later] : []),
  ]);
  markCatchUp(draft.blocks, kept, tasks);
  const unplaced = unplacedFrom(left, tasks, zone);
  const fresh = new Set(draft.blocks.filter((b) => !kept.has(b.id)).map((b) => b.id));
  const blocks = nameSessions(draft.blocks.sort(byStart), fresh, tasks, method);
  return { blocks, unplaced, options: rankedOptions(input, unplaced, tasks, blocks) };
}
