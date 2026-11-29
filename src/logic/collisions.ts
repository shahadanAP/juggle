// Same-day deadlines (PRD Appendix A): when two or more graded items are due on one day, at most one
// of them keeps study time on that day. The others finish by the start of the day.
import type { PlannerInput } from '../types/index.js';
import type { SchedulerTask } from './tasks.js';
import { instantAt, zoneOf } from './time.js';

/**
 * The time each task's work should end by: its deadline, an apply-by day that hasn't passed yet
 * (`fromMs`), or midnight before a crowded due day.
 */
export function finishBy(input: PlannerInput, tasks: SchedulerTask[], fromMs = -Infinity): Map<string, number> {
  const byDay = new Map<string, SchedulerTask[]>();
  for (const t of tasks) if (t.isDeliverable) byDay.set(t.dueDate, [...(byDay.get(t.dueDate) ?? []), t]);
  // An apply-by day is an earlier aim; when there's no room before it, the deadline still applies.
  const ends = new Map(tasks.map((t) => [t.id, Math.min(t.dueMs, t.targetMs !== undefined && t.targetMs > fromMs ? t.targetMs : Infinity)]));
  for (const [date, due] of byDay) {
    if (due.length < 2) continue;
    // The item due last that day keeps that day; the rest are front-loaded.
    const keeper = due.reduce((a, b) => (b.dueMs > a.dueMs || (b.dueMs === a.dueMs && b.id > a.id) ? b : a));
    const midnight = instantAt(date, '00:00', zoneOf(input));
    for (const t of due) if (t !== keeper) ends.set(t.id, Math.min(t.dueMs, midnight));
  }
  return ends;
}
