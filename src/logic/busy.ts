// Time the scheduler may never use: sleep, classes, shifts, protected time, one-off events and exam sittings.
import type { ISODate, PlannerInput, WeeklySlot } from '../types/index.js';
import { shiftsInWeek } from './capacity.js';
import { classItemId, classesInWeek, isStudyFree, skippedClasses } from './classes.js';
import { examSittings } from './exams.js';
import { protectedIn } from './limits.js';
import {
  addDays,
  dayInWeek,
  instantAt,
  instantMs,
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

/** Busy time with what it is, so a refusal can say what is in the way. */
export interface Busy extends Interval {
  what: string;
  sleep?: boolean;
  /** Time the student set aside themselves, so they can say to use it anyway. */
  soft?: 'protected' | 'free';
}

/**
 * Classes (term weeks only; none in breaks, on no-class days, when cancelled or when the student agreed
 * to miss one), protected time and the usual shifts of one week.
 */
function repeatingInWeek(input: PlannerInput, week: ISODate): Busy[] {
  const n = weekNumberOf(input, week);
  const zone = zoneOf(input);
  // The usual shifts stand in until the real roster for the week is confirmed.
  const usual = shiftsInWeek(input, week).confirmed ? [] : input.shiftPatterns;
  const slots: (WeeklySlot & { what: string })[] = [
    ...protectedIn(input, week).map((p) => ({ ...p, what: p.label, soft: 'protected' as const })),
    ...usual.map((p) => ({ ...p, what: `your ${p.jobLabel} shift` })),
  ];
  const skipped = new Set(skippedClasses(input));
  const classes = classesInWeek(input, week)
    .filter((o) => !skipped.has(classItemId(o.course.id, o.date, o.slot.start)))
    .map((o): Busy => ({ ...rangeOn(o.date, o.slot, zone), what: `${o.course.code} class` }));
  return [...slots.filter((s) => occursInWeek(s, n, week)).map((s): Busy => ({ ...rangeOn(dayInWeek(week, s.day), s, zone), what: s.what, soft: 'soft' in s ? (s.soft as Busy['soft']) : undefined })), ...classes];
}

/** Every busy interval that can touch a day from `fromDate` to `toDate`, each named. */
export function busyNamed(input: PlannerInput, fromDate: ISODate, toDate: ISODate): Busy[] {
  const zone = zoneOf(input);
  const night = { start: input.profile.sleepStart, end: input.profile.sleepEnd };
  const busy: Busy[] = [];
  for (let day = addDays(fromDate, -1); day <= toDate; day = addDays(day, 1)) busy.push({ ...rangeOn(day, night, zone), what: 'your sleep time', sleep: true });
  // One week early, so a Sunday night slot running past midnight is included.
  for (let week = mondayOf(addDays(fromDate, -7)); week <= toDate; week = addDays(week, 7)) {
    busy.push(...repeatingInWeek(input, week));
  }
  // Listed shifts always block time, confirmed or not.
  for (const s of input.shifts) busy.push({ startMs: instantMs(s.start), endMs: instantMs(s.end), what: `your ${s.jobLabel} shift` });
  for (const e of input.oneOffEvents) busy.push({ startMs: instantMs(e.start), endMs: instantMs(e.end), what: e.title, soft: isStudyFree(e) ? 'free' : undefined });
  // Midterms and finals are written in person: the sitting is busy (see EXAM_SITTING_MIN).
  busy.push(...examSittings(input).map((x) => ({ ...x, what: 'an exam' })));
  return busy;
}

/** Every busy interval that can touch a day from `fromDate` to `toDate`. */
export function busyTimes(input: PlannerInput, fromDate: ISODate, toDate: ISODate): Interval[] {
  return busyNamed(input, fromDate, toDate).map(({ startMs, endMs }) => ({ startMs, endMs }));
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
