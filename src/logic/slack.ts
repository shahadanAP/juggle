// Least slack first: blocks whose latest possible start comes soonest are placed first.
import type { Interval } from './busy.js';
import { GRID_MIN } from './chunks.js';
import { lowerBound } from './grid.js';
import type { SchedulerTask } from './tasks.js';

const CELL_MS = GRID_MIN * 60_000;

export interface Chunk {
  task: SchedulerTask;
  index: number; // position within the task
  minutes: number;
  latestStartMs: number; // the latest start that still leaves room for this block and the ones after it
}

/** Blocks for one task. `free` holds the free cells in time order; `dueMs` is when the work must end. */
export function chunksFor(free: Interval[], task: SchedulerTask, sizes: number[], dueMs: number): Chunk[] {
  const usable = lowerBound(free, dueMs + 1, (c) => c.endMs); // free cells that end by the deadline
  let cellsAfter = 0;
  const chunks: Chunk[] = [];
  for (let index = sizes.length - 1; index >= 0; index--) {
    cellsAfter += sizes[index] / GRID_MIN;
    const at = usable - cellsAfter;
    const latestStartMs = at >= 0 ? free[at].startMs : (free[0]?.startMs ?? dueMs) + at * CELL_MS;
    chunks.push({ task, index, minutes: sizes[index], latestStartMs });
  }
  return chunks.reverse();
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Least slack first, then goal priority, then task id. */
export function bySlack(a: Chunk, b: Chunk): number {
  return (
    a.latestStartMs - b.latestStartMs ||
    a.task.priority - b.task.priority ||
    byText(a.task.id, b.task.id) ||
    a.index - b.index
  );
}
