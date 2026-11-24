/**
 * Work carried over by a check-in (`carry:<blockId>` tasks) lives only in the schedule, not in the
 * planner input, so a rebuild from the input can't recreate it. Screens that rebuild the schedule use
 * this to make sure those hours never drop silently.
 */
import type { PlanBlock, ScheduleResult } from '../types';

export function isCarry(x: { taskId: string }): boolean {
  return x.taskId.startsWith('carry:');
}

/**
 * Adds back what a rebuild lost: locked blocks the scheduler didn't return, and carried-over hours that
 * were unplaced. `isGone` marks carried work that is no longer needed (e.g. its application was sent).
 */
export function keepCarried(
  before: ScheduleResult,
  after: ScheduleResult,
  locked: PlanBlock[],
  isGone: (x: { taskId: string }) => boolean = () => false,
): ScheduleResult {
  const have = new Set(after.blocks.map((b) => b.id));
  const missing = locked.filter((b) => !have.has(b.id));
  const blocks =
    missing.length > 0
      ? [...after.blocks, ...missing].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
      : after.blocks;
  // Placed blocks don't make an item disappear here: part of the same carried task may still be unplaced.
  const listed = new Set(after.unplaced.map((u) => u.taskId));
  const placedBefore = new Set(before.blocks.map((b) => b.id));
  const newlyPlaced = new Set(after.blocks.filter((b) => !placedBefore.has(b.id)).map((b) => b.taskId));
  const lost = before.unplaced.filter((u) => isCarry(u) && !listed.has(u.taskId) && !newlyPlaced.has(u.taskId) && !isGone(u));
  if (missing.length === 0 && lost.length === 0) return after;
  return { ...after, blocks, unplaced: [...after.unplaced, ...lost] };
}
