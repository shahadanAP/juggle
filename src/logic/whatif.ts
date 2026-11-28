// What-if (FR-11): try a change without saving it. Returns the Crunch Radar before and after, and
// what would move in the plan. Nothing passed in is changed.
import type { ChangeEvent, ISODateTime, PlannerInput, ScheduleResult, WhatIfResult } from '../types/index.js';
import { computeWeeklyLoad } from './load.js';
import { rebalance } from './rebalance.js';

export function whatIf(input: PlannerInput, current: ScheduleResult, change: ChangeEvent, now: ISODateTime): WhatIfResult {
  const tried = rebalance(input, current, change, now);
  return { before: computeWeeklyLoad(input), after: computeWeeklyLoad(tried.input), diff: tried.result.diff };
}
