// Manually dragging a study block to a new time (Week's timetable). A manual move can never do what the
// scheduler itself would never do: go in the past or past a deadline, or overlap a class, a shift,
// protected time or another block.
import { placementProblem } from './calendarRules.js';
import type { ISODateTime, PlannerInput, PlanBlock, ScheduleResult } from '../types/index.js';

export type MoveCheck = { ok: true } | { ok: false; reason: string };

/**
 * Whether `blockId` could move to `[newStart, newEnd)` under the calendar's rules (calendarRules.ts):
 * not in the past, before its deadline, and over nothing else. Checked fresh each time (not cached),
 * since the schedule changes under a drag.
 */
export function canPlaceAt(input: PlannerInput, schedule: ScheduleResult, blockId: string, newStart: ISODateTime, newEnd: ISODateTime, now: ISODateTime): MoveCheck {
  const block = schedule.blocks.find((b) => b.id === blockId);
  const reason = placementProblem(input, schedule, { blockId, taskId: block?.taskId, start: newStart, end: newEnd, was: block }, now);
  return reason ? { ok: false, reason } : { ok: true };
}

/** The block, moved and pinned (a manual move always pins: the next rebalance won't undo it). Pure —
 * the caller passes the result to setSchedule, the same way togglePin does. */
export function moveBlock(schedule: ScheduleResult, blockId: string, newStart: ISODateTime, newEnd: ISODateTime): ScheduleResult {
  return {
    ...schedule,
    blocks: schedule.blocks.map((b): PlanBlock => (b.id === blockId ? { ...b, start: newStart, end: newEnd, pinned: true } : b)),
  };
}

/** A brand-new, hand-placed activity: not tied to any course or application, so it gets its own
 * `adhoc:` taskId (the one prefix every taskId-prefix consumer in src/logic already falls through
 * safely on, the same way `app:`/`buffer:` do). Always pinned, the same reasoning as a manual move:
 * nothing placed by hand should be silently moved again by the next rebalance. Validate with
 * `canPlaceAt` before adding it to `schedule.blocks`, exactly as for a reschedule. */
export function newAdhocBlock(title: string, start: ISODateTime, end: ISODateTime): PlanBlock {
  return { id: crypto.randomUUID(), taskId: `adhoc:${crypto.randomUUID()}`, title, kind: 'study', start, end, pinned: true, done: false };
}
