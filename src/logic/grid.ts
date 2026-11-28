// The full scheduler's working state: free 30-minute cells, and what each day already holds.
import type { ISODate } from '../types/index.js';
import type { Interval } from './busy.js';
import type { StudySlot } from './slots.js';

export const BREAK_MS = 15 * 60_000;
const MAX_RUN = 2; // blocks back to back before a break is needed

export interface Grid {
  cells: StudySlot[]; // free cells in time order
  stepMin: number; // the length of one cell
  taken: Uint8Array;
  dayHours: Map<ISODate, number>;
  taskDays: Map<string, number>; // blocks per task per day
  spans: Interval[]; // every block on the plan, sorted by start
}

export const newGrid = (cells: StudySlot[], stepMin = 30): Grid => ({
  cells,
  stepMin,
  taken: new Uint8Array(cells.length),
  dayHours: new Map(),
  taskDays: new Map(),
  spans: [],
});

/** Index of the first item whose `key` is at or after `ms` (items sorted by that key). */
export function lowerBound<T>(items: T[], ms: number, key: (item: T) => number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(items[mid]) < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** How many blocks would sit back to back (gaps under 15 minutes) with `span` added. */
export function runLength(spans: Interval[], span: Interval): number {
  const at = lowerBound(spans, span.startMs, (s) => s.startMs);
  let run = 1;
  for (let i = at - 1, edge = span.startMs; i >= 0 && edge - spans[i].endMs < BREAK_MS; i--, run++) {
    edge = spans[i].startMs;
  }
  for (let i = at, edge = span.endMs; i < spans.length && spans[i].startMs - edge < BREAK_MS; i++, run++) {
    edge = spans[i].endMs;
  }
  return run;
}

export const needsBreak = (spans: Interval[], span: Interval) => runLength(spans, span) > MAX_RUN;

/** A stretch of study that may go on for `maxMs` before a break of at least `breakMs`. */
export interface LongBreak {
  maxMs: number;
  breakMs: number;
}

/** True when adding `span` would make a stretch of study too long without a long break. */
export function needsLongBreak(spans: Interval[], span: Interval, rule: LongBreak): boolean {
  const at = lowerBound(spans, span.startMs, (s) => s.startMs);
  let studied = span.endMs - span.startMs;
  for (let i = at - 1, edge = span.startMs; i >= 0 && edge - spans[i].endMs < rule.breakMs; i--) {
    studied += spans[i].endMs - spans[i].startMs;
    edge = spans[i].startMs;
  }
  for (let i = at, edge = span.endMs; i < spans.length && spans[i].startMs - edge < rule.breakMs; i++) {
    studied += spans[i].endMs - spans[i].startMs;
    edge = spans[i].endMs;
  }
  return studied > rule.maxMs;
}

const dayKey = (taskId: string, date: ISODate) => `${taskId}|${date}`;

export const blocksOfTaskOn = (grid: Grid, taskId: string, date: ISODate) =>
  grid.taskDays.get(dayKey(taskId, date)) ?? 0;

/** Puts a block on the plan: its cells are used, and it counts towards its day. */
export function reserve(grid: Grid, taskId: string, date: ISODate, span: Interval): void {
  const hours = (span.endMs - span.startMs) / 3_600_000;
  grid.dayHours.set(date, (grid.dayHours.get(date) ?? 0) + hours);
  grid.taskDays.set(dayKey(taskId, date), blocksOfTaskOn(grid, taskId, date) + 1);
  grid.spans.splice(lowerBound(grid.spans, span.startMs, (s) => s.startMs), 0, span);
  const first = lowerBound(grid.cells, span.startMs + 1, (c) => c.endMs);
  for (let i = first; i < grid.cells.length && grid.cells[i].startMs < span.endMs; i++) grid.taken[i] = 1;
}

/** The span of `count` free cells in a row from cell `i`, all on one day; null if there isn't one. */
export function freeRun(grid: Grid, i: number, count: number): Interval | null {
  const first = grid.cells[i];
  for (let k = 0; k < count; k++) {
    const cell = grid.cells[i + k];
    if (!cell || grid.taken[i + k] || cell.date !== first.date) return null;
    if (k > 0 && cell.startMs !== grid.cells[i + k - 1].endMs) return null;
  }
  return { startMs: first.startMs, endMs: grid.cells[i + count - 1].endMs };
}
