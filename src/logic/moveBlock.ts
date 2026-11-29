// Manually dragging a study block to a new time (Week's timetable). Reuses the same busy-time and
// overlap primitives the scheduler itself uses (busy.ts), so a manual move can never do what the
// scheduler itself would never do: overlap a class, a shift, protected time or another block.
import { busyTimes, overlaps, type Interval } from './busy.js';
import { instantMs, localDateOf, zoneOf } from './time.js';
import type { ISODateTime, PlannerInput, PlanBlock, ScheduleResult } from '../types/index.js';

export type MoveCheck = { ok: true } | { ok: false; reason: string };

/** Whether `blockId` could move to `[newStart, newEnd)` without overlapping anything it must never
 * touch. Checked fresh each time (not cached), since the schedule changes under a drag. */
export function canPlaceAt(input: PlannerInput, schedule: ScheduleResult, blockId: string, newStart: ISODateTime, newEnd: ISODateTime): MoveCheck {
  const candidate: Interval = { startMs: instantMs(newStart), endMs: instantMs(newEnd) };
  if (candidate.endMs <= candidate.startMs) return { ok: false, reason: "That doesn't leave any time for it." };
  if (instantMs(newStart) < instantMs(input.semesterStart) || instantMs(newEnd) > instantMs(input.semesterEnd)) {
    return { ok: false, reason: "That's outside your semester." };
  }
  const zone = zoneOf(input);
  const fromDate = localDateOf(newStart, zone);
  const toDate = localDateOf(newEnd, zone);
  const busy = busyTimes(input, fromDate, toDate);
  if (busy.some((b) => overlaps(b, candidate))) {
    return { ok: false, reason: "That's over a class, a shift, or your protected time." };
  }
  const others = schedule.blocks.filter((b) => b.id !== blockId);
  const hits = others.some((b) => overlaps({ startMs: instantMs(b.start), endMs: instantMs(b.end) }, candidate));
  if (hits) return { ok: false, reason: 'Something else is already there.' };
  return { ok: true };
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
