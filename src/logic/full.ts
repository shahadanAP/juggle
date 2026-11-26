// The full scheduler (PRD Appendix B): a 30-minute grid, least slack first, a break after two blocks
// in a row, and every hour that doesn't fit reported as unplaced. Locked blocks never move.
import type { ISODate } from '../types';
import type { Interval } from './busy.js';
import { GRID_MIN } from './chunks.js';
import { blocksOfTaskOn, freeRun, lowerBound, needsBreak, type Grid } from './grid.js';
import type { Chunk } from './slack.js';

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
