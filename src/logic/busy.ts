// Time the scheduler may never use: sleep, classes, shifts, protected time, one-off events and exam sittings.
import type { ISODate, PlannerInput, WeeklySlot } from '../types/index.js';
import { shiftsInWeek } from './capacity.js';
import { examSittings } from './exams.js';
import { protectedIn } from './limits.js';
import {
  addDays,
  dayInWeek,
  instantAt,
  instantMs,
  isBreakWeek,
  mondayOf,
  occursInWeek,
  weekNumberOf,
  zoneOf,
} from './time.js';

export interface Interval {
  startMs: number;
  endMs: number;
}

export const overlaps = (a: Interval, b: Interval) => a.startMs < b.endMs && b.startMs < a.endMs;

/** A wall-clock range starting on `date`; an end before the start runs past midnight. */
function rangeOn(date: ISODate, slot: { start: string; end: string }, zone: string): Interval {
  const endDate = slot.end < slot.start ? addDays(date, 1) : date;
  return { startMs: instantAt(date, slot.start, zone), endMs: instantAt(endDate, slot.end, zone) };
}

/** Classes (term weeks only, none in breaks), protected time and the usual shifts of one week. */
function repeatingInWeek(input: PlannerInput, week: ISODate): Interval[] {
  const n = weekNumberOf(input, week);
  const inTerm = week >= mondayOf(input.semesterStart) && week <= mondayOf(input.semesterEnd);
  const slots: WeeklySlot[] = protectedIn(input, week);
  if (inTerm && !isBreakWeek(input, week)) slots.push(...input.courses.flatMap((c) => c.classMeetings));
  // The usual shifts stand in until the real roster for the week is confirmed.
  if (!shiftsInWeek(input, week).confirmed) slots.push(...input.shiftPatterns);
  const zone = zoneOf(input);
  return slots.filter((s) => occursInWeek(s, n)).map((s) => rangeOn(dayInWeek(week, s.day), s, zone));
}

/** Every busy interval that can touch a day from `fromDate` to `toDate`. */
export function busyTimes(input: PlannerInput, fromDate: ISODate, toDate: ISODate): Interval[] {
  const zone = zoneOf(input);
  const night = { start: input.profile.sleepStart, end: input.profile.sleepEnd };
  const busy: Interval[] = [];
  for (let day = addDays(fromDate, -1); day <= toDate; day = addDays(day, 1)) busy.push(rangeOn(day, night, zone));
  // One week early, so a Sunday night slot running past midnight is included.
  for (let week = mondayOf(addDays(fromDate, -7)); week <= toDate; week = addDays(week, 7)) {
    busy.push(...repeatingInWeek(input, week));
  }
  // Listed shifts always block time, confirmed or not.
  for (const item of [...input.shifts, ...input.oneOffEvents]) {
    busy.push({ startMs: instantMs(item.start), endMs: instantMs(item.end) });
  }
  // Midterms and finals are written in person: the sitting is busy (see EXAM_SITTING_MIN).
  busy.push(...examSittings(input));
  return busy;
}

/** The same busy time as non-overlapping intervals in time order. */
export function mergeBusy(busy: Interval[]): Interval[] {
  const sorted = [...busy].filter((b) => b.endMs > b.startMs).sort((a, b) => a.startMs - b.startMs);
  const merged: Interval[] = [];
  for (const b of sorted) {
    const last = merged[merged.length - 1];
    if (last && b.startMs <= last.endMs) last.endMs = Math.max(last.endMs, b.endMs);
    else merged.push({ startMs: b.startMs, endMs: b.endMs });
  }
  return merged;
}
