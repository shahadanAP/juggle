// What the semester view draws: each week's forecast with what is due in it, and two term-wide facts.
// Display only: the workload maths stays in src/logic.
import type { ISODate, ISODateTime, WeekLoad } from '../../types';
import type { WeekTiming } from './radarUtils';

export interface DueEntry {
  id: string;
  kind: 'exam' | 'graded' | 'application';
  code: string; // "FNCE 341", or the company
  title: string; // "Midterm", or the role
  at: ISODateTime;
  date: ISODate;
  /** Handed in, or sent. */
  done: boolean;
}

export interface SemesterWeek extends WeekLoad {
  timing: WeekTiming;
  isBreak: boolean;
  due: DueEntry[];
  /** Midterms and finals written this week. */
  exams: number;
}

export interface Semester {
  weeks: SemesterWeek[];
  /** All the term's work over all its free time. */
  fullness: number;
  /** Graded items still waiting for a date, so the chart doesn't look complete when it isn't. */
  undated: number;
}
