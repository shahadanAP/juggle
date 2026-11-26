// Ranked ways to make room when work doesn't fit (PRD Appendix B step 6). Each says what it frees.
import type { PlannerInput, UnplacedItem, UnplacedOption } from '../types';
import { shiftsInWeek } from './capacity.js';
import type { SchedulerTask } from './tasks.js';
import { addDays, localDateOf, mondayOf, toIso, zoneOf } from './time.js';

/** Half hours, rounded down, never more than what is missing. */
const freed = (hours: number, missing: number) => Math.floor(Math.min(hours, missing) * 2) / 2;

/** From the earliest window opening to the latest deadline among the work that didn't fit. */
export interface Crunch {
  startMs: number;
  endMs: number;
  missingH: number;
  weeks: string[]; // Mondays it touches
}

export function crunchOf(input: PlannerInput, unplaced: UnplacedItem[], tasks: SchedulerTask[]): Crunch {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const hit = unplaced.flatMap((u) => byId.get(u.taskId) ?? []);
  const startMs = Math.min(...hit.map((t) => t.windowStartMs));
  const endMs = Math.max(...hit.map((t) => t.dueMs));
  const zone = zoneOf(input);
  const weeks: string[] = [];
  const last = mondayOf(localDateOf(toIso(endMs), zone));
  for (let w = mondayOf(localDateOf(toIso(startMs), zone)); w <= last; w = addDays(w, 7)) weeks.push(w);
  return { startMs, endMs, missingH: unplaced.reduce((a, u) => a + u.hours, 0), weeks };
}

/** (2) Ask for fewer shifts: the work hours in those weeks. */
export function shiftOption(input: PlannerInput, crunch: Crunch, weekLabel: string): UnplacedOption[] {
  const hours = crunch.weeks.flatMap((w) => shiftsInWeek(input, w).shifts).reduce((a, s) => a + s.hours, 0);
  const h = freed(hours, crunch.missingH);
  if (h <= 0) return [];
  return [{ kind: 'shift_message', text: `Ask your manager for fewer hours the week of ${weekLabel} (frees up to ${h} h)`, hoursFreed: h }];
}
