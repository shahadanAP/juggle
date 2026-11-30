// Which classes actually happen, and what the plan does when one was missed or cancelled.
// Classes repeat every week of term, except in break weeks, on no-class days (closures, exams) and
// when the student said a class was cancelled. A missed class becomes catch-up work. Pure.
import type { ClassAnswer, Course, HHMM, ISODate, PlannerInput, WeeklySlot } from '../types/index.js';
import { addDays, clockHours, dayInWeek, isBreakWeek, mondayOf, occursInWeek, weekNumberOf } from './time.js';

/** Check-in key for one class meeting on a day: '<courseId>@<HH:MM>'. */
export const classKey = (courseId: string, start: HHMM) => `${courseId}@${start}`;

export interface ClassOccurrence {
  course: Course;
  slot: WeeklySlot;
  date: ISODate;
  key: string;
}

/** Classes the student agreed to miss for something firmer, by item id (`class:<course>@<date>@<start>`). */
export type PlannerInputWithSkips = PlannerInput & { skippedClasses?: string[] };
export const skippedClasses = (input: PlannerInput): string[] => (input as PlannerInputWithSkips).skippedClasses ?? [];
export const classItemId = (courseId: string, date: ISODate, start: string) => `class:${courseId}@${date}@${start}`;

/**
 * Time the student kept free of study ("Saturday free"). It is saved with their events so planning
 * stays off it, but it isn't something they're busy with: work and plans can go there.
 */
export const isStudyFree = (event: { id: string }) => /^free-(day|time):/.test(event.id);

/** A university closure, or a day before the first class or after the last one. */
export function noClassOn(input: PlannerInput, date: ISODate): boolean {
  return (input.noClassDays ?? []).some((d) => d.date === date);
}

/** What the student said about a class on a day, or null when they didn't say. */
export function classAnswer(input: PlannerInput, courseId: string, date: ISODate, start: HHMM): ClassAnswer | null {
  return input.checkins.find((c) => c.date === date)?.classes?.[classKey(courseId, start)] ?? null;
}

/**
 * Class meetings in one week, by date. `termOnly` (default true) leaves out weeks outside the term.
 * Break weeks, no-class days and classes marked cancelled are never in it.
 */
export function classesInWeek(input: PlannerInput, week: ISODate, opts: { termOnly?: boolean } = {}): ClassOccurrence[] {
  const monday = mondayOf(week);
  const inTerm = monday >= mondayOf(input.semesterStart) && monday <= mondayOf(input.semesterEnd);
  if ((opts.termOnly ?? true) && !inTerm) return [];
  if (isBreakWeek(input, monday)) return [];
  const n = weekNumberOf(input, monday);
  return input.courses.flatMap((course) =>
    course.classMeetings
      .filter((slot) => occursInWeek(slot, n, monday))
      .map((slot) => ({ course, slot, date: dayInWeek(monday, slot.day), key: classKey(course.id, slot.start) }))
      .filter((o) => !noClassOn(input, o.date) && classAnswer(input, o.course.id, o.date, o.slot.start) !== 'cancelled'),
  );
}

/** Class meetings on one day (cancelled ones included when `withCancelled`, for the check-in form). */
export function classesOn(input: PlannerInput, date: ISODate, opts: { withCancelled?: boolean } = {}): ClassOccurrence[] {
  const monday = mondayOf(date);
  const inTerm = date >= input.semesterStart && date <= input.semesterEnd;
  if (!inTerm || isBreakWeek(input, monday) || noClassOn(input, date)) return [];
  const n = weekNumberOf(input, monday);
  return input.courses
    .flatMap((course) =>
      course.classMeetings
        .filter((slot) => occursInWeek(slot, n, monday) && dayInWeek(monday, slot.day) === date)
        .map((slot) => ({ course, slot, date, key: classKey(course.id, slot.start) })),
    )
    .filter((o) => opts.withCancelled || classAnswer(input, o.course.id, date, o.slot.start) !== 'cancelled')
    .sort((a, b) => a.slot.start.localeCompare(b.slot.start));
}

/** Hours of class in a week, as the capacity model counts them (break weeks: none). */
export function classHoursInWeek(input: PlannerInput, week: ISODate): number {
  return classesInWeek(input, week, { termOnly: false }).reduce((sum, o) => sum + clockHours(o.slot.start, o.slot.end), 0);
}

export interface MissedClass {
  course: Course;
  slot: WeeklySlot;
  date: ISODate;
  /** Catch up before this day: the course's next class, at least 3 days on, within the term. */
  dueDate: ISODate;
  hours: number;
}

/** Days given to catch up on a missed class, at least. */
export const CATCH_UP_MIN_DAYS = 3;
/** Catch-up takes about as long as the class (a recording, or the slides and notes). */
const CATCH_UP_FACTOR = 1;

/** The course's next class after `date`, if there is one within three weeks. */
export function nextClassAfter(input: PlannerInput, course: Course, date: ISODate): ISODate | null {
  for (let d = addDays(date, 1); d <= addDays(date, 21) && d <= input.semesterEnd; d = addDays(d, 1)) {
    if (classesOn(input, d).some((o) => o.course.id === course.id)) return d;
  }
  return null;
}

/** Every class the student said they missed, with the time and day to catch up. */
export function missedClasses(input: PlannerInput): MissedClass[] {
  const out: MissedClass[] = [];
  for (const checkin of input.checkins) {
    for (const [key, answer] of Object.entries(checkin.classes ?? {})) {
      if (answer !== 'missed') continue;
      const at = key.lastIndexOf('@');
      const courseId = key.slice(0, at);
      const start = key.slice(at + 1);
      const course = input.courses.find((c) => c.id === courseId);
      const slot = course?.classMeetings.find((s) => s.start === start);
      if (!course || !slot) continue;
      const soonest = addDays(checkin.date, CATCH_UP_MIN_DAYS);
      const next = nextClassAfter(input, course, checkin.date);
      let dueDate = next && next > soonest ? next : soonest;
      if (dueDate > input.semesterEnd) dueDate = input.semesterEnd;
      const hours = Math.max(0.5, Math.round(clockHours(slot.start, slot.end) * CATCH_UP_FACTOR * 4) / 4);
      out.push({ course, slot, date: checkin.date, dueDate, hours });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.slot.start.localeCompare(b.slot.start));
}
