/**
 * Adding things to the plan outside Auto-Rebalance (applications, graded items): rebuild the
 * schedule around what must not move, and say exactly what changed. Pure; never mutates.
 */
import { DateTime } from 'luxon';
import { buildPlanSchedule, isNotImplemented } from '../../lib/engine';
import { hoursBetween, nowIso } from '../../lib/format';
import type { ISODateTime, PlanBlock, PlannerInput, RebalanceDiff, ScheduleResult, UserState } from '../../types';

export interface PlanChange {
  before: { input: PlannerInput; schedule: ScheduleResult | null };
  after: { input: PlannerInput; schedule: ScheduleResult };
  diff: RebalanceDiff;
}

const ms = (t: ISODateTime) => DateTime.fromISO(t).toMillis();

/** Blocks a rebuild must keep exactly: done, pinned, or already started. */
export function lockedBlocks(schedule: ScheduleResult | null, now: ISODateTime): PlanBlock[] {
  return (schedule?.blocks ?? []).filter((b) => b.done || b.pinned || ms(b.start) < ms(now));
}

/** Locked blocks are always part of the plan, whether or not the scheduler returns them. */
function build(input: PlannerInput, now: ISODateTime, locked: PlanBlock[]): ScheduleResult {
  const result = buildPlanSchedule(input, { from: now, locked });
  const have = new Set(result.blocks.map((b) => b.id));
  const missing = locked.filter((b) => !have.has(b.id));
  if (missing.length === 0) return result;
  const blocks = [...result.blocks, ...missing].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return { ...result, blocks };
}

/**
 * Rebuilds the schedule for a plan that only gained work. A task that disappears although nothing
 * was removed (e.g. hours carried over by a check-in) is kept where it was, so no hours drop silently.
 */
export function replan(input: PlannerInput, current: ScheduleResult | null, now: ISODateTime): ScheduleResult {
  const locked = lockedBlocks(current, now);
  const first = build(input, now, locked);
  if (!current) return first;
  const present = new Set([...first.blocks, ...first.unplaced].map((x) => x.taskId));
  const lost = current.blocks.filter((b) => !present.has(b.taskId));
  const result = lost.length > 0 ? build(input, now, [...locked, ...lost]) : first;
  const known = new Set([...result.blocks, ...result.unplaced].map((x) => x.taskId));
  const lostUnplaced = current.unplaced.filter((u) => u.taskId.startsWith('carry:') && !known.has(u.taskId));
  return lostUnplaced.length > 0 ? { ...result, unplaced: [...result.unplaced, ...lostUnplaced] } : result;
}

/** What moved, was added or was removed, by block id. */
export function diffSchedules(before: ScheduleResult | null, after: ScheduleResult): RebalanceDiff {
  const old = new Map((before?.blocks ?? []).map((b) => [b.id, b]));
  const next = new Set(after.blocks.map((b) => b.id));
  const diff: RebalanceDiff = { moved: [], added: [], removed: [], protectedTouched: false };
  for (const b of after.blocks) {
    const was = old.get(b.id);
    if (!was) diff.added.push(b);
    else if (ms(was.start) !== ms(b.start) || ms(was.end) !== ms(b.end)) {
      diff.moved.push({ blockId: b.id, title: b.title, from: { start: was.start, end: was.end }, to: { start: b.start, end: b.end } });
    }
  }
  diff.removed = (before?.blocks ?? []).filter((b) => !next.has(b.id));
  return diff;
}

/** Computes the change without applying it. Throws when the scheduler fails. */
export function planChange(state: UserState, nextInput: PlannerInput, now: ISODateTime = nowIso()): PlanChange {
  const schedule = replan(nextInput, state.schedule, now);
  return {
    before: { input: state.input, schedule: state.schedule },
    after: { input: nextInput, schedule },
    diff: diffSchedules(state.schedule, schedule),
  };
}

/** Planned and unplaced hours for some tasks, e.g. 'app:<id>'. */
export function taskHours(schedule: ScheduleResult, taskIds: string[]): { planned: number; unplaced: number; first: ISODateTime | null } {
  const ids = new Set(taskIds);
  const blocks = schedule.blocks.filter((b) => ids.has(b.taskId));
  return {
    planned: blocks.reduce((sum, b) => sum + hoursBetween(b.start, b.end), 0),
    unplaced: schedule.unplaced.filter((u) => ids.has(u.taskId)).reduce((sum, u) => sum + u.hours, 0),
    first: blocks.map((b) => b.start).sort()[0] ?? null,
  };
}

/** Plain message when the schedule couldn't be rebuilt. Nothing was saved. */
export function planErrorMessage(err: unknown): string {
  if (isNotImplemented(err)) return "Planning study time isn't available in this version yet. Nothing was added, and your entries are still here.";
  return "Juggle couldn't replan with this. Nothing was added, and your entries are still here. Try again.";
}
