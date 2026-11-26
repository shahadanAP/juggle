// The full scheduler (PRD Appendix B): a 30-minute grid, least slack first, a break after two blocks
// in a row, and every hour that doesn't fit reported as unplaced. Locked blocks never move.
import type { ISODate, ISODateTime, PlanBlock, PlannerInput } from '../types';
import type { Interval } from './busy.js';
import { chunkSizes, GRID_MIN, gridMinutes } from './chunks.js';
import { blocksOfTaskOn, freeRun, lowerBound, needsBreak, newGrid, reserve, type Grid } from './grid.js';
import { handledHours } from './progress.js';
import { bySlack, chunksFor, type Chunk } from './slack.js';
import { studySlots } from './slots.js';
import { schedulerTasks, type SchedulerTask } from './tasks.js';
import { instantMs, localDateOf, zoneOf } from './time.js';

const MAX_PER_TASK_PER_DAY = 2;
const EPS = 1e-6;

export interface Rules {
  earliestMs: number;
  dueMs: number;
  maxDayHours: number;
  spread: boolean; // at most two blocks of one task per day
}

/** The earliest place for a block that keeps every rule, or null. */
export function findSpot(grid: Grid, chunk: Chunk, rules: Rules): { date: ISODate; span: Interval } | null {
  const cells = chunk.minutes / GRID_MIN;
  const hours = chunk.minutes / 60;
  for (let i = lowerBound(grid.cells, rules.earliestMs, (c) => c.startMs); i < grid.cells.length; i++) {
    const { date, startMs } = grid.cells[i];
    if (startMs + chunk.minutes * 60_000 > rules.dueMs) break;
    if (grid.taken[i] || (grid.dayHours.get(date) ?? 0) + hours > rules.maxDayHours + EPS) continue;
    if (rules.spread && blocksOfTaskOn(grid, chunk.task.id, date) >= MAX_PER_TASK_PER_DAY) continue;
    const span = freeRun(grid, i, cells);
    if (span && span.endMs <= rules.dueMs && !needsBreak(grid.spans, span)) return { date, span };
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
export function chunksToPlace(input: PlannerInput, draft: Draft, tasks: SchedulerTask[], from: ISODateTime): Chunk[] {
  const free = draft.grid.cells.filter((_, i) => !draft.grid.taken[i]);
  const kept = [...draft.blocks];
  return tasks
    .flatMap((task) => {
      const handled = handledHours(input, kept, task.id, instantMs(from));
      const minutes = gridMinutes(gridMinutes(task.hours) / 60 - handled);
      return chunksFor(free, task, chunkSizes(minutes, task.chunkMin), task.dueMs);
    })
    .sort(bySlack);
}

export const tasksFrom = (input: PlannerInput, fromMs: number) =>
  schedulerTasks(input).filter((t) => t.dueMs > fromMs);
