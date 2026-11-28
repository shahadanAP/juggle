// The defaults a realistic day needs that the student's data doesn't give. Amounts of travel, meals,
// chores and free time come from the student's own profile; these say how to lay them out. Research
// supports breaks and time to switch between activities but gives no exact lengths, so these values
// are judgement calls, and each one can be changed per student (`room.rules`).
import type { PlannerInput } from '../types/index.js';
import { roomOf } from './settings.js';

export interface MealWindow {
  name: 'Breakfast' | 'Lunch' | 'Dinner';
  /** The window, in hours after waking, and the share of the day's meal time it gets. */
  fromH: number;
  toH: number;
  share: number;
}

export interface DayRules {
  changeoverMin: number; // clear time before and after every commitment
  recoveryAfterH: number; // outings with more committed hours than this earn a rest afterwards
  recoveryMinPerH: number; // minutes of rest for each hour beyond that
  recoveryMaxMin: number;
  minHomeMin: number; // stay out unless going home would give at least this long there
  wakeUpMin: number; // getting ready after waking
  windDownMin: number; // no study just before sleep
  mealPortion: number; // the part of living time that is meals; the rest is chores
  meals: MealWindow[];
  longRunH: number; // after this much study with only short breaks, a long break
  longBreakMin: number;
  freeFloor: number; // the least share of weekly free time a suggestion may leave
}

export const DEFAULT_RULES: DayRules = {
  changeoverMin: 15,
  recoveryAfterH: 4,
  recoveryMinPerH: 10,
  recoveryMaxMin: 60,
  minHomeMin: 60,
  wakeUpMin: 30,
  windDownMin: 30,
  mealPortion: 0.6,
  meals: [
    { name: 'Breakfast', fromH: 0, toH: 3, share: 0.2 },
    { name: 'Lunch', fromH: 4, toH: 8, share: 0.35 },
    { name: 'Dinner', fromH: 10, toH: 14, share: 0.45 },
  ],
  longRunH: 3,
  longBreakMin: 45,
  freeFloor: 0.5,
};

export const rulesOf = (input: PlannerInput): DayRules => ({ ...DEFAULT_RULES, ...roomOf(input).rules });
