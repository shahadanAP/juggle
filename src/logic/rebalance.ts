// Auto-Rebalance: apply a change, keep what must not move, replan the rest, report the difference.
import type { ChangeEvent, ISODateTime, PlanBlock, PlannerInput, RebalanceResult, ScheduleResult } from '../types';
import { applyChange } from './changes.js';
import { diffBlocks } from './diff.js';
import { buildScheduleSimple } from './simple.js';
import { instantMs, plusDays, zoneOf } from './time.js';

const REPLAN_DAYS = 21;

/** History, finished work and pinned blocks never move. */
function isFixed(block: PlanBlock, nowMs: number): boolean {
  return block.done || block.pinned || instantMs(block.start) < nowMs;
}

/** The blocks a replan leaves alone: fixed ones, and those more than three weeks away. */
export function keptBlocks(input: PlannerInput, blocks: PlanBlock[], nowMs: number): PlanBlock[] {
  const horizonMs = plusDays(nowMs, REPLAN_DAYS, zoneOf(input));
  return blocks.filter((b) => isFixed(b, nowMs) || instantMs(b.start) > horizonMs);
}

export function rebalance(
  input: PlannerInput,
  current: ScheduleResult,
  change: ChangeEvent,
  now: ISODateTime,
): { input: PlannerInput; result: RebalanceResult } {
  const next = applyChange(input, change);
  const locked = keptBlocks(next, current.blocks, instantMs(now));
  // Task 4 switches this to the full scheduler.
  const schedule = buildScheduleSimple(next, { from: now, locked });
  return { input: next, result: { schedule, diff: diffBlocks(current.blocks, schedule.blocks) } };
}
