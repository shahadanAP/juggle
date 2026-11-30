/**
 * Starting Juggle part-way through the term: how far in it is, and the graded work that is already
 * past. That work was handed in (or missed) before Juggle, so it isn't planned and isn't "overdue".
 * Pure.
 */
import { DateTime } from 'luxon';
import type { Course, Deliverable, ISODate, ISODateTime, PlannerInput } from '../types';

export interface TermProgress {
  /** 1-based week of the term, kept within it. */
  week: number;
  weeks: number;
}

export function termProgress(term: { start: ISODate; end: ISODate }, today: ISODate): TermProgress {
  const first = DateTime.fromISO(term.start).startOf('week');
  const weeksTo = (d: ISODate) => Math.floor(DateTime.fromISO(d).startOf('week').diff(first, 'weeks').weeks + 1e-6) + 1;
  const weeks = Math.max(1, weeksTo(term.end));
  return { week: Math.min(weeks, Math.max(1, weeksTo(today))), weeks };
}

/** The term is under way: far enough in that earlier work is worth explaining. */
export const LATE_FROM_WEEK = 3;

export interface PastItem {
  course: Course;
  item: Deliverable;
}

/** Graded items still open in the plan although their due time passed before `before`. Oldest first. */
export function pastItems(input: Pick<PlannerInput, 'courses' | 'grades'>, before: ISODateTime): PastItem[] {
  const marked = new Set(input.grades.map((g) => g.deliverableId));
  const limit = Date.parse(before);
  return input.courses
    .flatMap((course) => course.deliverables.filter((d) => d.status === 'scheduled' && d.due && Date.parse(d.due) < limit && !marked.has(d.id)).map((item) => ({ course, item })))
    .sort((a, b) => (a.item.due ?? '').localeCompare(b.item.due ?? ''));
}

/** The plan with past items marked done, except those in `stillOwed` (D2L shows no hand-in). Same object when nothing changes. */
export function settlePast(input: PlannerInput, now: ISODateTime, stillOwed: ReadonlySet<string> = new Set()): PlannerInput {
  const ids = new Set(pastItems(input, now).map((p) => p.item.id).filter((id) => !stillOwed.has(id)));
  if (ids.size === 0) return input;
  return {
    ...input,
    courses: input.courses.map((c) => (c.deliverables.some((d) => ids.has(d.id)) ? { ...c, deliverables: c.deliverables.map((d) => (ids.has(d.id) ? { ...d, status: 'done' as const } : d)) } : c)),
  };
}
