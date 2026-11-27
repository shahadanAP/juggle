// Whether blocks already on the plan still work after a change.
import type { PlanBlock, PlannerInput } from '../types/index.js';
import { busyTimes, overlaps } from './busy.js';
import { instantMs, localDateOf, zoneOf } from './time.js';

/** The blocks that don't overlap sleep, classes, shifts, protected time or events. */
export function freeOfBusy(input: PlannerInput, blocks: PlanBlock[]): PlanBlock[] {
  if (blocks.length === 0) return [];
  const zone = zoneOf(input);
  const dates = blocks.map((b) => localDateOf(b.start, zone)).sort();
  const busy = busyTimes(input, dates[0], dates[dates.length - 1]);
  return blocks.filter((b) => {
    const span = { startMs: instantMs(b.start), endMs: instantMs(b.end) };
    return !busy.some((x) => overlaps(x, span));
  });
}
