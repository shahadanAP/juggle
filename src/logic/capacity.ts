// Free hours per week:
// (168 − sleep − classes − shifts − protected − commute − living − social − one-off events) × (1 − slack)
//
// Repeating slots (sleep, classes, usual shifts, protected time) use wall-clock lengths. Dated items
// (confirmed shifts, one-off events) use the real time between their start and end.
import type { ISODate, PlannerInput, Shift, WeeklySlot } from '../types/index.js';
import { examSittings } from './exams.js';
import {
  clockHours,
  dayInWeek,
  elapsedHours,
  instantMs,
  isBreakWeek,
  localDateOf,
  mondayOf,
  occursInWeek,
  roundH,
  weekBounds,
  weekNumberOf,
  zoneOf,
} from './time.js';

const HOURS_PER_WEEK = 168;
const NIGHTS_PER_WEEK = 7;

export interface WorkedShift {
  date: ISODate; // local date the shift starts on
  hours: number; // hours worked
  blockedHours: number; // hours taken out of capacity (on-call shifts may block only part)
  offCampus: boolean;
}

/**
 * The shifts that count for a week: the confirmed roster when the week has any confirmed shift,
 * otherwise the usual pattern plus any extra shifts listed before the roster is confirmed.
 */
export function shiftsInWeek(input: PlannerInput, weekStart: ISODate): { confirmed: boolean; shifts: WorkedShift[] } {
  const zone = zoneOf(input);
  const listed = input.shifts.filter((s) => mondayOf(localDateOf(s.start, zone)) === weekStart);
  const worked = (s: Shift): WorkedShift => {
    const hours = elapsedHours(instantMs(s.start), instantMs(s.end));
    return { date: localDateOf(s.start, zone), hours, blockedHours: hours, offCampus: s.offCampus };
  };
  const roster = listed.filter((s) => s.confirmed);
  if (roster.length > 0) return { confirmed: true, shifts: roster.map(worked) };
  const n = weekNumberOf(input, weekStart);
  const usual = input.shiftPatterns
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
  return { confirmed: false, shifts: [...usual, ...listed.map(worked)] };
}

function slotHours(slots: WeeklySlot[], weekNumber: number): number {
  return slots.filter((s) => occursInWeek(s, weekNumber)).reduce((sum, s) => sum + clockHours(s.start, s.end), 0);
}

/** One-off event time that falls inside the week. */
function eventHours(input: PlannerInput, weekStart: ISODate): number {
  const { startMs, endMs } = weekBounds(weekStart, zoneOf(input));
  return input.oneOffEvents.reduce(
    (sum, e) => sum + elapsedHours(Math.max(instantMs(e.start), startMs), Math.min(instantMs(e.end), endMs)),
    0,
  );
}

/** Exam sitting time that falls inside the week (the scheduler treats it as busy too). */
function examHours(input: PlannerInput, weekStart: ISODate): number {
  const { startMs, endMs } = weekBounds(weekStart, zoneOf(input));
  return examSittings(input).reduce((sum, x) => sum + elapsedHours(Math.max(x.startMs, startMs), Math.min(x.endMs, endMs)), 0);
}

/** Hours of free time for flexible work in the week containing `weekStart`. Never below 0. */
export function weeklyCapacity(input: PlannerInput, weekStart: ISODate): number {
  const monday = mondayOf(weekStart);
  const n = weekNumberOf(input, monday);
  const { profile } = input;
  const sleep = NIGHTS_PER_WEEK * clockHours(profile.sleepStart, profile.sleepEnd);
  const classes = isBreakWeek(input, monday)
    ? 0
    : slotHours(input.courses.flatMap((c) => c.classMeetings), n);
  const work = shiftsInWeek(input, monday).shifts.reduce((sum, s) => sum + s.blockedHours, 0);
  const free =
    HOURS_PER_WEEK -
    sleep -
    classes -
    work -
    slotHours(input.protectedBlocks, n) -
    profile.commuteH -
    profile.livingTimeH -
    profile.socialReserveH -
    eventHours(input, monday) -
    examHours(input, monday);
  return roundH(Math.max(0, free * (1 - profile.slack)));
}
