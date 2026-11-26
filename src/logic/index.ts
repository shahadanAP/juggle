// The Juggle engine: pure, deterministic TypeScript (no clock, network or randomness).
// Owner: Abdul (src/logic/). Contract: docs/tasks/abdul.md.
// Functions still to be built throw "not implemented" so the front end can tell.
import type {
  ChangeEvent,
  FixSuggestion,
  ISODateTime,
  PlannerInput,
  ScheduleResult,
  WeekLoad,
  WeeklyReview,
  WhatIfResult,
} from '../types';

export { weeklyCapacity } from './capacity.js';
export { computeWeeklyLoad } from './load.js';
export { buildSchedule } from './full.js';
export { buildScheduleSimple } from './simple.js';
export { rebalance } from './rebalance.js';

export function suggestFixes(_input: PlannerInput, _weeks: WeekLoad[]): FixSuggestion[] {
  throw new Error('not implemented: suggestFixes');
}

export function updatePace(
  _input: PlannerInput,
  _review: WeeklyReview,
  _schedule: ScheduleResult,
): PlannerInput {
  throw new Error('not implemented: updatePace');
}

export function whatIf(
  _input: PlannerInput,
  _current: ScheduleResult,
  _change: ChangeEvent,
  _now: ISODateTime,
): WhatIfResult {
  throw new Error('not implemented: whatIf');
}
