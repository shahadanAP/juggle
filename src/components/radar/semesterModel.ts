// What the semester view draws: each week's forecast with what is due in it, and two term-wide facts.
// Display only: the workload maths stays in src/logic.
import { DEFAULT_TIMEZONE, toLocalDate, weekStartOf } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, WeekLoad } from '../../types';
import { weekTiming, type WeekTiming } from './radarUtils';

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

function dueEntries(input: PlannerInput, tz: string): DueEntry[] {
  const graded = input.courses.flatMap((c) =>
    c.deliverables.flatMap((d): DueEntry[] =>
      d.due && d.status !== 'TBA'
        ? [{ id: d.id, kind: d.type === 'midterm' || d.type === 'final' ? 'exam' : 'graded', code: c.code, title: d.title, at: d.due, date: toLocalDate(d.due, tz), done: d.status === 'done' }]
        : [],
    ),
  );
  const applications = input.applications
    .filter((a) => a.deadline && a.stage !== 'rejected')
    .map((a): DueEntry => ({ id: a.id, kind: 'application', code: a.company, title: a.role, at: a.deadline, date: toLocalDate(a.deadline, tz), done: a.stage !== 'researching' || !!a.submittedAt }));
  return [...graded, ...applications].sort((a, b) => a.at.localeCompare(b.at));
}

export function buildSemester(input: PlannerInput, weeks: WeekLoad[], currentWeekStart: ISODate): Semester {
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const byWeek = new Map<ISODate, DueEntry[]>();
  for (const entry of dueEntries(input, tz)) {
    const monday = weekStartOf(entry.date, tz);
    byWeek.set(monday, [...(byWeek.get(monday) ?? []), entry]);
  }
  const breaks = new Set(input.breakWeeks.map((d) => weekStartOf(d, tz)));
  const out = weeks.map((w): SemesterWeek => {
    const due = byWeek.get(w.weekStart) ?? [];
    return { ...w, timing: weekTiming(w.weekStart, currentWeekStart), isBreak: breaks.has(w.weekStart), due, exams: due.filter((d) => d.kind === 'exam').length };
  });
  const demand = weeks.reduce((a, w) => a + w.demandH, 0);
  const capacity = weeks.reduce((a, w) => a + w.capacityH, 0);
  const undated = input.courses.reduce((a, c) => a + c.deliverables.filter((d) => d.status === 'TBA').length, 0);
  return { weeks: out, fullness: capacity > 0 ? demand / capacity : 0, undated };
}
