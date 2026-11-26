// The Juggle engine: pure, deterministic TypeScript (no clock, network or randomness).
// Owner: Abdul (src/logic/). Contract: docs/tasks/abdul.md.
// Functions still to be built throw "not implemented" so the front end can tell.
import type {
  ChangeEvent,
  ISODateTime,
  PlannerInput,
  ScheduleResult,
  WhatIfResult,
} from '../types';

export { weeklyCapacity } from './capacity.js';
export { computeWeeklyLoad } from './load.js';
export { buildSchedule } from './full.js';
export { suggestFixes } from './fixes.js';
export { updatePace } from './pace.js';
export { buildScheduleSimple } from './simple.js';
export { rebalance } from './rebalance.js';

export function whatIf(
  _input: PlannerInput,
  _current: ScheduleResult,
  _change: ChangeEvent,
  _now: ISODateTime,
): WhatIfResult {
  throw new Error('not implemented: whatIf');
}
