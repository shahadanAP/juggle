// Free hours per week:
// (168 − sleep − classes − shifts − protected − commute − living − social − one-off events) × (1 − slack)
//
// Repeating slots (sleep, classes, usual shifts, protected time) use wall-clock lengths. Dated items
// (confirmed shifts, one-off events) use the real time between their start and end.
import type { ISODate, PlannerInput } from '../types';
import {
  clockHours,
  dayInWeek,
  elapsedHours,
  instantMs,
  localDateOf,
  mondayOf,
  occursInWeek,
  weekNumberOf,
  zoneOf,
} from './time.js';

export interface WorkedShift {
  date: ISODate; // local date the shift starts on
  hours: number; // hours worked
  blockedHours: number; // hours taken out of capacity (on-call shifts may block only part)
  offCampus: boolean;
}

/**
 * The shifts that count for a week: the confirmed roster when the week has any confirmed shift,
 * otherwise the usual pattern.
 */
export function shiftsInWeek(input: PlannerInput, weekStart: ISODate): { confirmed: boolean; shifts: WorkedShift[] } {
  const zone = zoneOf(input);
  const roster = input.shifts.filter((s) => s.confirmed && mondayOf(localDateOf(s.start, zone)) === weekStart);
  if (roster.length > 0) {
    const shifts = roster.map((s) => {
      const hours = elapsedHours(instantMs(s.start), instantMs(s.end));
      return { date: localDateOf(s.start, zone), hours, blockedHours: hours, offCampus: s.offCampus };
    });
    return { confirmed: true, shifts };
  }
  const n = weekNumberOf(input, weekStart);
  const shifts = input.shiftPatterns
    .filter((p) => occursInWeek(p, n))
    .map((p) => {
      const hours = clockHours(p.start, p.end);
      return {
        date: dayInWeek(weekStart, p.day),
        hours,
        blockedHours: (hours * (p.onCallPct ?? 100)) / 100,
        offCampus: p.offCampus,
      };
    });
  return { confirmed: false, shifts };
}
