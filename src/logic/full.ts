// The full scheduler (PRD Appendix B): a 30-minute grid, least slack first, a break after two blocks
// in a row, and every hour that doesn't fit reported as unplaced. Locked blocks never move.
import type { ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, UnplacedItem } from '../types/index.js';
import type { Interval } from './busy.js';
import { carryTasks } from './carryover.js';
import { chunkSizes, GRID_MIN, gridMinutes } from './chunks.js';
import { finishBy } from './collisions.js';
import { crowdsGroup, nameSessions, type StudyRules } from './methods.js';
import { blocksOfTaskOn, freeRun, lowerBound, needsBreak, newGrid, reserve, type Grid } from './grid.js';
import { rankedOptions } from './options.js';
import { handledHours } from './progress.js';
import { bySlack, chunksFor, type Chunk } from './slack.js';
import { studySlots } from './slots.js';
import { byDeadline, schedulerTasks, type SchedulerTask } from './tasks.js';
import { deadlineText, instantMs, localDateOf, toIso, zoneOf } from './time.js';

const MAX_PER_TASK_PER_DAY = 2;
const EPS = 1e-6;

export interface Rules {
  earliestMs: number;
  dueMs: number;
  maxDayHours: number;
  spread: boolean; // at most a few blocks of one task per day
  perDay?: number; // how many "a few" is (default 2)
  avoid?: (span: Interval) => boolean; // places to pass over while there is room elsewhere
}

/** The earliest place for a block that keeps every rule, or null. */
export function findSpot(grid: Grid, chunk: Chunk, rules: Rules): { date: ISODate; span: Interval } | null {
  const cells = chunk.minutes / GRID_MIN;
  const hours = chunk.minutes / 60;
  for (let i = lowerBound(grid.cells, rules.earliestMs, (c) => c.startMs); i < grid.cells.length; i++) {
    const { date, startMs } = grid.cells[i];
    if (startMs + chunk.minutes * 60_000 > rules.dueMs) break;
    if (grid.taken[i] || (grid.dayHours.get(date) ?? 0) + hours > rules.maxDayHours + EPS) continue;
    if (rules.spread && blocksOfTaskOn(grid, chunk.task.id, date) >= (rules.perDay ?? MAX_PER_TASK_PER_DAY)) continue;
    const span = freeRun(grid, i, cells);
    if (span && span.endMs <= rules.dueMs && !needsBreak(grid.spans, span) && !rules.avoid?.(span)) return { date, span };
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
export function startDraft(input: PlannerInput, fromMs: number, untilMs: number, locked: PlanBlock[]): Draft {
  const draft: Draft = { grid: newGrid(studySlots(input, fromMs, untilMs, GRID_MIN)), blocks: [], ids: new Set() };
  for (const block of locked) {
    if (draft.ids.has(block.id)) continue;
    draft.ids.add(block.id);
    draft.blocks.push({ ...block });
    const span = { startMs: instantMs(block.start), endMs: instantMs(block.end) };
    reserve(draft.grid, block.taskId, localDateOf(block.start, zoneOf(input)), span);
  }
  return draft;
}

/** Every block still to place, least slack first. Hours already handled by locked blocks are left out. */
export function chunksToPlace(
  input: PlannerInput,
  draft: Draft,
  tasks: SchedulerTask[],
  from: ISODateTime,
  carried: ReadonlySet<string>,
  chunkMin?: number,
): Chunk[] {
  const free = draft.grid.cells.filter((_, i) => !draft.grid.taken[i]);
  const ends = finishBy(input, tasks);
  const kept = [...draft.blocks];
  return tasks
    .flatMap((task) => {
      const handled = handledHours(input, kept, task.id, instantMs(from), carried);
      const minutes = gridMinutes(gridMinutes(task.hours) / 60 - handled);
      return chunksFor(free, task, chunkSizes(minutes, chunkMin ?? task.chunkMin), ends.get(task.id) ?? task.dueMs);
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

const byStart = (a: PlanBlock, b: PlanBlock) =>
  instantMs(a.start) - instantMs(b.start) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function buildSchedule(
  input: PlannerInput,
  opts: { from: ISODateTime; locked?: PlanBlock[]; method?: StudyRules },
): ScheduleResult {
  const method = opts.method ?? {};
  const fromMs = instantMs(opts.from);
  const locked = opts.locked ?? [];
  const carry = carryTasks(input, locked, fromMs);
  const tasks = [...tasksFrom(input, fromMs), ...carry.tasks.filter((t) => t.dueMs > fromMs)].sort(byDeadline);
  const untilMs = Math.max(fromMs, ...tasks.map((t) => t.dueMs));
  const draft = startDraft(input, fromMs, untilMs, locked);
  const kept = new Set(draft.ids);
  const maxDayHours = input.profile.maxFlexHoursPerDay;
  const ends = finishBy(input, tasks);
  const rules = (spread: boolean, start: (t: SchedulerTask) => number, early = true, mix = false) => (t: SchedulerTask) => ({
    earliestMs: Math.max(fromMs, start(t)),
    dueMs: early ? (ends.get(t.id) ?? t.dueMs) : t.dueMs,
    maxDayHours,
    spread,
    perDay: method.perTaskPerDay,
    avoid: mix ? (span: Interval) => crowdsGroup(input, draft.blocks, t.id, span) : undefined,
  });
  const window = (t: SchedulerTask) => (method.startEarly ? t.extendedStartMs : t.windowStartMs);
  // No room in the window: pull forward up to two lead windows, then allow more than two blocks of a
  // task a day, then use a crowded due day itself rather than leave hours unplaced. A method's own
  // preference (mixing courses) is tried first and given up before any hour is left out.
  const left = placeAll(draft, chunksToPlace(input, draft, tasks, opts.from, carry.carried, method.chunkMin), [
    ...(method.interleave ? [rules(true, window, true, true)] : []),
    rules(true, window),
    rules(true, (t) => t.extendedStartMs),
    rules(false, (t) => t.extendedStartMs),
    rules(false, (t) => t.extendedStartMs, false),
  ]);
  const unplaced = unplacedFrom(left, tasks, zoneOf(input));
  const fresh = new Set(draft.blocks.filter((b) => !kept.has(b.id)).map((b) => b.id));
  const blocks = nameSessions(draft.blocks.sort(byStart), fresh, tasks, method);
  return { blocks, unplaced, options: rankedOptions(input, unplaced, tasks, blocks) };
}
