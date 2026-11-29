/**
 * Setup from the extension's D2L read: the term and every course with its due dates go straight
 * into the draft, so the Courses screen isn't needed. Pure.
 */
import type { D2lSnapshot, ISODate } from '../../types';
import { semesterFromSnapshot, termFromSnapshot } from '../imports/d2lSemester';
import { courseFromDraft, knownTermLabel, type Draft } from './model';

import { outlineCounts, type D2lUnit } from './outlines';

export interface FromD2l {
  units?: Record<string, D2lUnit>;
  readAt: string;
  courses: number;
  due: number;
  /** "Winter 2027", when the term is a known one. */
  term: string | null;
}

/** The Courses step's index in the wizard. */
export const COURSES_STEP = 1;

/**
 * The draft with D2L's semester in it, or null when there's nothing to bring in (no courses this
 * term) or the student already has courses. The term only changes while setup is still at its start.
 */
export function withD2lSemester(draft: Draft, snapshot: D2lSnapshot, today: ISODate): Draft | null {
  if (draft.courses.length > 0 || draft.editing || (draft.pending?.length ?? 0) > 0) return null;
  const tz = draft.profile.timezone;
  const fresh = draft.visited === 0;
  const known = fresh ? termFromSnapshot(snapshot, today) : null;
  const term = known ? { start: known.start, end: known.end, breakWeeks: [...known.breakWeeks] } : draft.term;
  const { drafts, due, units } = semesterFromSnapshot(snapshot, term, tz);
  if (drafts.length === 0) return null;
  const courses = [...draft.courses];
  for (const cd of drafts) courses.push(courseFromDraft(cd, courses, tz));
  const fromD2l: FromD2l = { readAt: snapshot.readAt, courses: courses.length, due, term: knownTermLabel(term), units };
  return { ...draft, term, courses, fromD2l };
}

/**
 * Courses came from D2L, every outline is read and nothing is left to ask, so the step is left out
 * of the track.
 * Still shown while the student is on it (they opened it to check).
 */
export function skipsCourses(draft: Draft, courseErrors: number): boolean {
  const { reading, attention } = outlineCounts(draft);
  return !!draft.fromD2l && draft.courses.length > 0 && courseErrors === 0 && !draft.editing && reading === 0 && attention === 0 && draft.step !== COURSES_STEP;
}
