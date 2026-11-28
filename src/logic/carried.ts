// Work carried over by a check-in (`carry:` tasks) can't be rebuilt from the input yet, so a replan
// must hold on to it: it is never dropped silently.
import type { PlanBlock, PlannerInput, ScheduleResult, UnplacedItem } from '../types/index.js';
import { freeOfBusy } from './fits.js';
import { elapsedHours, instantMs } from './time.js';

export const isCarried = (x: { taskId: string }) => x.taskId.startsWith('carry:');

/** Carried blocks that can stay, plus anything carried that has no place, one entry per task. */
export function carriedWork(
  input: PlannerInput,
  current: ScheduleResult,
  nowMs: number,
): { blocks: PlanBlock[]; unplaced: UnplacedItem[] } {
  const carried = current.blocks.filter(isCarried);
  const past = (b: PlanBlock) => b.done || b.pinned || instantMs(b.start) < nowMs;
  const free = new Set(freeOfBusy(input, carried));
  const blocks = carried.filter((b) => past(b) || free.has(b));
  const unplaced = new Map(current.unplaced.filter(isCarried).map((u) => [u.taskId, { ...u }]));
  for (const b of carried.filter((x) => !blocks.includes(x))) {
    const hours = elapsedHours(instantMs(b.start), instantMs(b.end));
    const item = unplaced.get(b.taskId);
    if (item) item.hours += hours;
    else unplaced.set(b.taskId, { taskId: b.taskId, title: b.title, hours, reason: 'Its planned time is no longer free' });
  }
  return { blocks, unplaced: [...unplaced.values()] };
}
