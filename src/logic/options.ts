// Ranked ways to make room when work doesn't fit (PRD Appendix B step 6). Each says what it frees.
import type { GoalType, PlanBlock, PlannerInput, UnplacedItem, UnplacedOption } from '../types';
import { shiftsInWeek } from './capacity.js';
import type { SchedulerTask } from './tasks.js';
import { addDays, elapsedHours, instantMs, localDateOf, mondayOf, toIso, zoneOf } from './time.js';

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

const goalTypeOf = (taskId: string): GoalType => (/^(carry:)*(app|buffer):/.test(taskId) ? 'career' : 'academic');

/** (1) Do less for the least important goal that has study time planned in those weeks. */
export function goalOption(input: PlannerInput, crunch: Crunch, blocks: PlanBlock[]): UnplacedOption[] {
  const movable = blocks.filter((b) => !b.done && !b.pinned && instantMs(b.start) >= crunch.startMs && instantMs(b.end) <= crunch.endMs);
  const goals = [...input.goals].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  for (const goal of goals) {
    const mine = movable.filter((b) => goalTypeOf(b.taskId) === goal.type);
    const h = freed(mine.reduce((a, b) => a + elapsedHours(instantMs(b.start), instantMs(b.end)), 0), crunch.missingH);
    if (h > 0) return [{ kind: 'reduce_goal', text: `Do less for "${goal.title}" these weeks (frees ${h} h)`, hoursFreed: h }];
  }
  return [];
}

/** (4) Use the weekly social time Juggle normally leaves free. Only if the student chooses to. */
export function socialOption(input: PlannerInput, crunch: Crunch): UnplacedOption[] {
  const h = freed(input.profile.socialReserveH * crunch.weeks.length, crunch.missingH);
  if (h <= 0) return [];
  return [{ kind: 'use_social_reserve', text: `Use some of your free social time, only if you want to (frees up to ${h} h)`, hoursFreed: h }];
}
