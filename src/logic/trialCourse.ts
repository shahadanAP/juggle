// Try a course before enrolling: the Crunch Radar with extra courses added, nothing saved. With no
// outline in hand a course gets a typical shape (assignments through the term, a midterm, a final)
// and typical class time, both said plainly on the screen so the student knows they are estimates.
import type { Course, Deliverable, ISODate, PlannerInput, WeekLoad } from '../types/index.js';
import { computeWeeklyLoad } from './load.js';
import { addDays, instantAt, mondayOf, zoneOf } from './time.js';

export interface Candidate {
  code: string;
  credits: number;
  difficulty: Course['difficulty'];
}

export const CANDIDATE_CREDITS = [3, 4, 6] as const;

const ID = (i: number) => `trial-${i}`;

/** A course with the usual term: assignments at about weeks 3, 6 and 9, a midterm at week 7, a final near the end. */
export function trialCourse(input: PlannerInput, c: Candidate, index: number): Course {
  const zone = zoneOf(input);
  const start = mondayOf(input.semesterStart);
  const dueOn = (week: number, dayOffset: number, time: '17:00' | '12:00'): string => new Date(instantAt(addDays(start, (week - 1) * 7 + dayOffset), time, zone)).toISOString();
  const id = ID(index);
  const item = (suffix: string, title: string, type: Deliverable['type'], weightPct: number, due: string): Deliverable => ({ id: `${id}-${suffix}`, courseId: id, title, type, due, weightPct, status: 'scheduled' });
  const finalDay: ISODate = addDays(mondayOf(input.semesterEnd), 0);
  return {
    id,
    code: c.code.trim().toUpperCase() || `COURSE ${index + 1}`,
    name: 'Course you are trying',
    credits: c.credits,
    difficulty: c.difficulty,
    targetBand: 'B',
    // Class time scales with credits: two meetings a week, Tuesday and Thursday afternoons.
    classMeetings: [
      { day: 'TUE', start: '14:00', end: `${14 + Math.max(1, Math.round(c.credits / 2))}:00` as `${number}:${number}` },
      { day: 'THU', start: '14:00', end: `${14 + Math.max(1, Math.round(c.credits / 2))}:00` as `${number}:${number}` },
    ],
    deliverables: [
      item('a1', 'Assignment 1', 'assignment', 10, dueOn(3, 4, '17:00')),
      item('a2', 'Assignment 2', 'assignment', 10, dueOn(6, 4, '17:00')),
      item('mid', 'Midterm', 'midterm', 25, dueOn(7, 2, '12:00')),
      item('a3', 'Assignment 3', 'assignment', 15, dueOn(9, 4, '17:00')),
      item('fin', 'Final', 'final', 40, new Date(instantAt(addDays(finalDay, 3), '12:00', zone)).toISOString()),
    ],
  };
}

/** The input with these courses added, for working out loads only. The original is untouched. */
export function withCandidates(input: PlannerInput, candidates: Candidate[]): PlannerInput {
  return { ...input, courses: [...input.courses, ...candidates.map((c, i) => trialCourse(input, c, i))] };
}

export interface Trial {
  before: WeekLoad[];
  after: WeekLoad[];
  /** Weeks that are overloaded after, and how many were before. */
  overloadedBefore: number;
  overloadedAfter: number;
}

export function tryCourses(input: PlannerInput, candidates: Candidate[]): Trial {
  const before = computeWeeklyLoad(input);
  const after = computeWeeklyLoad(withCandidates(input, candidates));
  const over = (l: WeekLoad[]) => l.filter((w) => w.status === 'red').length;
  return { before, after, overloadedBefore: over(before), overloadedAfter: over(after) };
}
