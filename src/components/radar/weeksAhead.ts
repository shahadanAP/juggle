import { computeWeeklyLoad } from '../../lib/engine';
import { DEFAULT_TIMEZONE, todayIso, weekStartOf } from '../../lib/format';
import type { PlannerInput, ScheduleResult, WeekLoad } from '../../types';

/** Every week from this one to the end of term, or none (no deliverables yet, or the forecast can't be worked out). */
export function weeksAhead(input: PlannerInput): WeekLoad[] {
  if (input.courses.every((c) => c.deliverables.length === 0)) return [];
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const current = weekStartOf(todayIso(tz), tz);
  try {
    return computeWeeklyLoad(input).filter((w) => w.weekStart >= current);
  } catch {
    return [];
  }
}

/** Hours of work the plan couldn't place anywhere yet. */
export function unplacedHours(schedule: ScheduleResult | null): number {
  return (schedule?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);
}
