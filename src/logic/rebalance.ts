// Auto-Rebalance: apply a change, keep what must not move, replan the rest, report the difference.
import type { StudyRules } from './methods.js';
import type { ChangeEvent, ISODateTime, PlanBlock, PlannerInput, RebalanceResult, ScheduleResult } from '../types/index.js';
import { carriedWork, isCarried } from './carried.js';
import { carryTasks } from './carryover.js';
import { applyChange, markDone } from './changes.js';
import { diffBlocks } from './diff.js';
import { freeOfBusy } from './fits.js';
import { schedulerTasks } from './tasks.js';
import { buildSchedule } from './full.js';
import { instantMs, plusDays, zoneOf } from './time.js';

const REPLAN_DAYS = 21;

/** History, finished work and pinned blocks never move. */
function isFixed(block: PlanBlock, nowMs: number): boolean {
  return block.done || block.pinned || instantMs(block.start) < nowMs;
}

/** Far-off blocks whose work still exists, that end by its deadline and that clash with nothing. */
function stillPossible(input: PlannerInput, blocks: PlanBlock[]): PlanBlock[] {
  const dueMs = new Map(schedulerTasks(input).map((t) => [t.id, t.dueMs]));
  return freeOfBusy(input, blocks).filter((b) => instantMs(b.end) <= (dueMs.get(b.taskId) ?? -Infinity));
}

/**
 * The blocks a replan leaves alone: fixed ones, and those more than three weeks away, unless the
 * change made them impossible.
 */
export function keptBlocks(input: PlannerInput, blocks: PlanBlock[], nowMs: number): PlanBlock[] {
  const horizonMs = plusDays(nowMs, REPLAN_DAYS, zoneOf(input));
  const far = blocks.filter((b) => !isFixed(b, nowMs) && instantMs(b.start) > horizonMs);
  const kept = new Set([...blocks.filter((b) => isFixed(b, nowMs)), ...stillPossible(input, far)]);
  return blocks.filter((b) => kept.has(b));
}

/**
 * Plans the next weeks again around what must stay: finished, pinned, started and far-off blocks.
 * Weekly reading and recruiting time that can't fit their week catch up the week after.
 */
export function replan(input: PlannerInput, current: ScheduleResult, now: ISODateTime, method?: StudyRules): ScheduleResult {
  const nowMs = instantMs(now);
  const { blocks } = current;
  // Carry-over rebuilt from check-ins is planned like any other work. Carried work from elsewhere
  // (older plans) can't be rebuilt, so it is held on to as it is.
  const rebuilt = new Set(carryTasks(input, blocks, nowMs).tasks.map((t) => t.id));
  const isOld = (x: { taskId: string }) => isCarried(x) && !rebuilt.has(x.taskId);
  const carried = carriedWork(input, { ...current, blocks: blocks.filter(isOld), unplaced: current.unplaced.filter(isOld) }, nowMs);
  const own = blocks.filter((b) => !isOld(b));
  const locked = [...keptBlocks(input, own, nowMs), ...carried.blocks];
  const planned = buildSchedule(input, { from: now, locked, method, catchUp: true });
  return { ...planned, unplaced: [...planned.unplaced, ...carried.unplaced] };
}

export function rebalance(
  input: PlannerInput,
  current: ScheduleResult,
  change: ChangeEvent,
  now: ISODateTime,
  method?: StudyRules,
): { input: PlannerInput; result: RebalanceResult } {
  const next = applyChange(input, change);
  const schedule = replan(next, { ...current, blocks: markDone(current.blocks, change) }, now, method);
  return { input: next, result: { schedule, diff: diffBlocks(current.blocks, schedule.blocks) } };
}
