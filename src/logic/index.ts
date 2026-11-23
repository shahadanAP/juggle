// Placeholder stubs (Task 0) so imports work from day 1.
// Owner: Abdul (src/logic/). Replace each body with the real implementation.
// Contract: docs/tasks/abdul.md. Parameters are prefixed with _ only until implemented.
import type {
  ChangeEvent,
  FixSuggestion,
  ISODate,
  ISODateTime,
  PlanBlock,
  PlannerInput,
  RebalanceResult,
  ScheduleResult,
  WeekLoad,
  WeeklyReview,
  WhatIfResult,
} from '../types';

export function weeklyCapacity(_input: PlannerInput, _weekStart: ISODate): number {
  throw new Error('not implemented: weeklyCapacity');
}

export function computeWeeklyLoad(_input: PlannerInput): WeekLoad[] {
  throw new Error('not implemented: computeWeeklyLoad');
}

export function buildScheduleSimple(
  _input: PlannerInput,
  _opts: { from: ISODateTime; locked?: PlanBlock[] },
): ScheduleResult {
  throw new Error('not implemented: buildScheduleSimple');
}

export function buildSchedule(
  _input: PlannerInput,
  _opts: { from: ISODateTime; locked?: PlanBlock[] },
): ScheduleResult {
  throw new Error('not implemented: buildSchedule');
}

export function rebalance(
  _input: PlannerInput,
  _current: ScheduleResult,
  _change: ChangeEvent,
  _now: ISODateTime,
): { input: PlannerInput; result: RebalanceResult } {
  throw new Error('not implemented: rebalance');
}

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
