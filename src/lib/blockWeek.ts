/**
 * Block Week: some courses (UCalgary's GERM 357, for one) meet all day, every weekday, for one week
 * before the term starts, and not at all after. An outline lists them as "Mon–Fri 9:00–17:00", which
 * read as weekly would fill every week of term with 40 hours of class.
 *
 * Code decides: a course whose times add up to more than any term-long course could meet, in a term
 * with an official Block Week, is held to that week. The outline reader also returns the dates when
 * the outline gives them; those always win.
 */
import { DateTime } from 'luxon';
import type { Course, ISODate, PlannerInput, WeeklySlot } from '../types';
import { UCALGARY_TERMS } from './academicCalendar';

/** More class than this a week can't be a term-long course: it's an intensive (block-week) one. */
export const INTENSIVE_WEEKLY_H = 20;
/** A block-week course's graded work is due within a few weeks of it. */
const WORK_DUE_WITHIN_DAYS = 21;

function hours(slot: WeeklySlot): number {
  const [sh, sm] = slot.start.split(':').map(Number);
  const [eh, em] = slot.end.split(':').map(Number);
  const h = (eh * 60 + em - (sh * 60 + sm)) / 60;
  return (h > 0 ? h : 0) * (slot.recurrence === 'biweekly' ? 0.5 : 1);
}

/** The official Block Week of the term these plan dates cover, if it has one. */
export function blockWeekFor(term: { start: ISODate; end: ISODate }): { start: ISODate; end: ISODate } | null {
  const official = UCALGARY_TERMS.find((t) => t.blockWeek && t.start <= term.end && t.end >= term.start);
  return official?.blockWeek ?? null;
}

/** The course held to Block Week when it is an intensive one, or the same course object. */
export function withBlockWeekCourse(course: Course, term: { start: ISODate; end: ISODate }): Course {
  const slots = course.classMeetings;
  if (slots.length === 0 || slots.some((s) => s.from || s.until)) return course;
  if (slots.reduce((sum, s) => sum + hours(s), 0) < INTENSIVE_WEEKLY_H) return course;
  const week = blockWeekFor(term);
  if (!week) return course;
  // Graded work spread across the term means a real term-long load (a placement, say): leave it.
  const lastDue = course.deliverables.reduce<string | null>((max, d) => (d.due && (!max || d.due > max) ? d.due : max), null);
  if (lastDue) {
    const latest = DateTime.fromISO(week.end).plus({ days: WORK_DUE_WITHIN_DAYS }).toISODate() ?? week.end;
    if (lastDue.slice(0, 10) > latest) return course;
  }
  return { ...course, classMeetings: slots.map((s) => ({ ...s, from: week.start, until: week.end })) };
}

/** Every intensive course held to its Block Week. Returns the same input object when nothing changes. */
export function withBlockWeeks(input: PlannerInput): PlannerInput {
  const term = { start: input.semesterStart, end: input.semesterEnd };
  let changed = false;
  const courses = input.courses.map((c) => {
    const next = withBlockWeekCourse(c, term);
    if (next !== c) changed = true;
    return next;
  });
  return changed ? { ...input, courses } : input;
}

/** "Aug 24 – 28" for a date-limited class, or null for a weekly one. */
export function classDatesLabel(slot: WeeklySlot): string | null {
  if (!slot.from && !slot.until) return null;
  const from = slot.from ? DateTime.fromISO(slot.from) : null;
  const until = slot.until ? DateTime.fromISO(slot.until) : null;
  if (from && until) return from.hasSame(until, 'month') ? `${from.toFormat('LLL d')} – ${until.toFormat('d')}` : `${from.toFormat('LLL d')} – ${until.toFormat('LLL d')}`;
  return from ? `from ${from.toFormat('LLL d')}` : `until ${until?.toFormat('LLL d')}`;
}
