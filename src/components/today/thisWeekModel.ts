import { applicationName, isPlaceholderCompany } from '../../lib/applications';
import { formatWeekRange, hoursBetween, toLocalDate, weekStartOf } from '../../lib/format';
import type { Deliverable, ISODate, PlannerInput, ScheduleResult } from '../../types';
import { daysOfWeek, itemsForWeek, shiftsForWeek, tzOf, weekHasConfirmedShifts } from '../week/weekModel';

export type WeekDeadlineKind = 'assignment' | 'quiz' | 'exam' | 'application';
export interface WeekDeadline { id: string; kind: WeekDeadlineKind; label: string; title: string; detail: string; date: ISODate; pastDue: boolean }
export interface ThisWeekOverview {
  start: ISODate; range: string; coursework: WeekDeadline[]; applications: WeekDeadline[];
  assignments: number; quizzes: number; exams: number; shiftCount: number; shiftHours: number;
  shiftsConfirmed: boolean; classCount: number; studyHours: number;
}

function taskKind(item: Deliverable): Exclude<WeekDeadlineKind, 'application'> {
  if (item.type === 'quiz') return 'quiz';
  if (item.type === 'midterm' || item.type === 'final') return 'exam';
  return 'assignment';
}

function taskLabel(item: Deliverable): string {
  if (item.type === 'quiz') return 'Quiz';
  if (item.type === 'midterm') return 'Midterm';
  if (item.type === 'final') return 'Exam';
  if (item.type === 'project') return 'Project';
  if (item.type === 'case_report') return 'Case report';
  return 'Assignment';
}

function applicationDate(app: PlannerInput['applications'][number], tz: string): ISODate {
  const deadline = toLocalDate(app.deadline, tz);
  return app.applyBy && app.applyBy < deadline ? app.applyBy : deadline;
}

const inWeek = (date: ISODate, start: ISODate, end: ISODate) => date >= start && date <= end;

/** Monday-to-Sunday deadlines plus the time already committed to work, classes and study. */
export function thisWeekOverview(input: PlannerInput, schedule: ScheduleResult | null, today: ISODate, now: string): ThisWeekOverview {
  const tz = tzOf(input);
  const start = weekStartOf(today, tz);
  const days = daysOfWeek(start);
  const end = days.at(-1) ?? start;
  const marked = new Set(input.grades.map((grade) => grade.deliverableId));
  const coursework = input.courses.flatMap((course) => course.deliverables.flatMap((item): WeekDeadline[] => {
    if (item.status !== 'scheduled' || !item.due || marked.has(item.id)) return [];
    const date = toLocalDate(item.due, tz);
    if (!inWeek(date, start, end)) return [];
    return [{
      id: `course:${item.id}`, kind: taskKind(item), label: taskLabel(item), title: item.title, detail: course.code, date,
      pastDue: date < today || (date === today && Date.parse(item.due) < Date.parse(now)),
    }];
  }));
  const applications = input.applications.flatMap((app): WeekDeadline[] => {
    if (app.stage !== 'researching' || app.submittedAt) return [];
    const date = applicationDate(app, tz);
    if (!inWeek(date, start, end)) return [];
    return [{
      id: `application:${app.id}`, kind: 'application', label: app.applyBy && app.applyBy === date ? 'Apply by' : 'Application',
      title: applicationName(app), detail: isPlaceholderCompany(app.company) ? '' : app.role, date,
      pastDue: date < today || (date === today && Date.parse(app.deadline) < Date.parse(now)),
    }];
  });
  const dueOrder = (a: WeekDeadline, b: WeekDeadline) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
  coursework.sort(dueOrder);
  applications.sort(dueOrder);

  const shifts = shiftsForWeek(input, start);
  const items = itemsForWeek(input, schedule, start);
  const studyHours = items
    .filter((item) => item.kind === 'block' && item.block.kind === 'study' && !item.block.done && Date.parse(item.end) > Date.parse(now))
    .reduce((sum, item) => sum + hoursBetween(item.start, item.end), 0);
  return {
    start, range: formatWeekRange(start), coursework, applications,
    assignments: coursework.filter((item) => item.kind === 'assignment').length,
    quizzes: coursework.filter((item) => item.kind === 'quiz').length,
    exams: coursework.filter((item) => item.kind === 'exam').length,
    shiftCount: shifts.length,
    shiftHours: shifts.reduce((sum, shift) => sum + hoursBetween(shift.start, shift.end), 0),
    shiftsConfirmed: weekHasConfirmedShifts(input, start),
    classCount: items.filter((item) => item.kind === 'class').length,
    studyHours,
  };
}
