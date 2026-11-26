// The full scheduler's working state: free 30-minute cells, and what each day already holds.
import type { ISODate } from '../types';
import type { Interval } from './busy.js';
import type { StudySlot } from './slots.js';

export const BREAK_MS = 15 * 60_000;
const MAX_RUN = 2; // blocks back to back before a break is needed

export interface Grid {
  cells: StudySlot[]; // free cells in time order
  taken: Uint8Array;
  dayHours: Map<ISODate, number>;
  taskDays: Map<string, number>; // blocks per task per day
  spans: Interval[]; // every block on the plan, sorted by start
}

export const newGrid = (cells: StudySlot[]): Grid => ({
  cells,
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
