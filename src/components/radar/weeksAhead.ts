import { computeWeeklyLoad } from '../../lib/engine';
import { DEFAULT_TIMEZONE, todayIso, weekStartOf } from '../../lib/format';
import type { PlannerInput, WeekLoad } from '../../types';

const WEEKS = 4;

/** The next four weeks from this one, or none (no deliverables yet, or the forecast can't be worked out). */
export function weeksAhead(input: PlannerInput): WeekLoad[] {
  if (input.courses.every((c) => c.deliverables.length === 0)) return [];
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const current = weekStartOf(todayIso(tz), tz);
  try {
    return computeWeeklyLoad(input)
      .filter((w) => w.weekStart >= current)
      .slice(0, WEEKS);
  } catch {
    return [];
  }
}
