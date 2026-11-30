// Hours of work the semester needs, one item per task, spread over local calendar days.
// Task ids are the ones the schedulers use: prep:<deliverableId>, upkeep:<courseId>:<weekStart>,
// app:<applicationId>, buffer:<weekStart>.
import type {
  ApplicationTask,
  Course,
  Deliverable,
  DeliverableType,
  ISODate,
  Lesson,
  ISODateTime,
  PaceKey,
  PlannerInput,
} from '../types/index.js';
import { missedClasses } from './classes.js';
import { recruitingDone } from './recruiting.js';
import { addDays, daysBetween, isBreakWeek, localDateOf, mondayOf, termWeeks, zoneOf } from './time.js';

const DIFFICULTY: Record<Course['difficulty'], number> = { easy: 0.8, normal: 1.0, hard: 1.3 };
const TARGET: Record<Course['targetBand'], number> = { A: 1.2, B: 1.0, C: 0.8 };
const BASE_PREP_H: Record<DeliverableType, number> = {
  quiz: 1,
  assignment: 2,
  case_report: 4,
  project: 6,
  midterm: 4,
  final: 5,
};
const LEAD_DAYS: Record<DeliverableType, number> = {
  quiz: 4,
  assignment: 7,
  midterm: 14,
  case_report: 21,
  project: 21,
  final: 21,
};
const UPKEEP_H_PER_CREDIT = 0.55;
const WEEKLY_LEAD_DAYS = 7;
const BREAK_UPKEEP_FACTOR = 0.3;
const APPLICATION_LEAD_DAYS = 7;
/** With an apply-by day, the work is spread over the days just before it. */
const APPLY_BY_LEAD_DAYS = 3;
const RECRUITING_BUFFER_H = 3;
const ROLLING_DAYS = 21;
const SUBMITTED_STAGES: ReadonlySet<ApplicationTask['stage']> = new Set(['applied', 'offer', 'rejected']);

export type WorkKind = 'prep' | 'upkeep' | 'application' | 'buffer';

export interface WorkItem {
  taskId: string;
  kind: WorkKind;
  label: string;
  hours: number;
  dueDate: ISODate; // the spread ends the day before this date
  dueAt: ISODateTime | null; // exact deadline; null = the start of dueDate
  leadDays: number; // the work window opens this many days before dueDate
  /** Aim to finish before the start of this date when there is room (an apply-by day); dueDate stays the limit. */
  targetDate?: ISODate;
  deliverableType?: DeliverableType; // prep only
  days: { date: ISODate; hours: number }[];
}

const paceFor = (input: PlannerInput, key: PaceKey) => input.pace[key] ?? 1;

/** Heavier assessments need more prep: weight ÷ 15, between 0.5 and 3. */
export function weightFactor(weightPct: number): number {
  return Math.min(3, Math.max(0.5, weightPct / 15));
}

/**
 * A short course (Block Week) that is over by `date`: its last class is past and nothing dated is
 * left in it. It needs no more study, whatever undated items it still lists.
 */
export function courseOver(input: PlannerInput, course: Course, date: ISODate): boolean {
  if (course.classMeetings.length === 0 || !course.classMeetings.every((s) => s.until && s.until < date)) return false;
  return !course.deliverables.some((d) => d.status !== 'done' && d.due && localDateOf(d.due, zoneOf(input)) >= date);
}

/** Weekly reading and review for one course (30% of it in break weeks). */
export function upkeepHours(input: PlannerInput, course: Course, weekStart: ISODate): number {
  if (courseOver(input, course, weekStart)) return 0;
  const hours =
    course.credits * UPKEEP_H_PER_CREDIT * DIFFICULTY[course.difficulty] * TARGET[course.targetBand] * paceFor(input, 'upkeep');
  return isBreakWeek(input, weekStart) ? hours * BREAK_UPKEEP_FACTOR : hours;
}

/** The student's own hour estimates by deliverable id, used instead of the usual figures. */
export type PlannerInputWithEstimates = PlannerInput & { prepEstimates?: Record<string, number> };

/** Total preparation for one deliverable. */
export function prepHours(input: PlannerInput, course: Course, d: Deliverable): number {
  const own = (input as PlannerInputWithEstimates).prepEstimates?.[d.id];
  if (own !== undefined) return own;
  return (
    BASE_PREP_H[d.type] *
    weightFactor(d.weightPct) *
    DIFFICULTY[course.difficulty] *
    TARGET[course.targetBand] *
    paceFor(input, d.type) *
    ((d.userSharePct ?? 100) / 100)
  );
}

/** Keeps a day inside the term, so work outside it is counted on the first or last day, never lost. */
function inTerm(input: PlannerInput, date: ISODate): ISODate {
  if (date < input.semesterStart) return input.semesterStart;
  return date > input.semesterEnd ? input.semesterEnd : date;
}

/** Linear ramp over the `lead` days before the due date: day i of 1..lead gets i / (1 + 2 + ... + lead). */
export function rampDays(dueDate: ISODate, lead: number, hours: number): WorkItem['days'] {
  const total = (lead * (lead + 1)) / 2;
  return Array.from({ length: lead }, (_, k) => ({
    date: addDays(dueDate, k - lead),
    hours: (hours * (k + 1)) / total,
  }));
}

/** The date a deliverable's work is planned towards, or null when it isn't scheduled at all. */
function deliverableDueDate(input: PlannerInput, course: Course, d: Deliverable): ISODate | null {
  if (d.status === 'done') return null;
  // A Block Week course that ended before the term's last weeks has nothing left to announce.
  if (!d.due && courseOver(input, course, input.semesterEnd)) return null;
  if (d.status === 'TBA') return input.semesterEnd;
  if (d.due) return localDateOf(d.due, zoneOf(input));
  return d.softDeadline ? addDays(input.semesterStart, ROLLING_DAYS) : null;
}

function prepItems(input: PlannerInput): WorkItem[] {
  return input.courses.flatMap((course) =>
    course.deliverables.flatMap((d): WorkItem[] => {
      const dueDate = deliverableDueDate(input, course, d);
      if (dueDate === null) return [];
      const hours = prepHours(input, course, d);
      return [
        {
          taskId: `prep:${d.id}`,
          kind: 'prep',
          label: `${course.code} ${d.title}${d.status === 'TBA' ? ' (TBA)' : ''}`,
          hours,
          dueDate,
          dueAt: d.status === 'TBA' ? null : d.due,
          leadDays: LEAD_DAYS[d.type],
          deliverableType: d.type,
          days: rampDays(dueDate, LEAD_DAYS[d.type], hours).map((day) => ({ ...day, date: inTerm(input, day.date) })),
        },
      ];
    }),
  );
}

/** The lessons a course has planned for one week (a lesson's `week` is that week's Monday). */
export function lessonsInWeek(input: PlannerInput, courseId: string, weekStart: ISODate): Lesson[] {
  return (input.lessons ?? []).filter((l) => l.courseId === courseId && l.status === 'planned' && l.week === weekStart);
}

/**
 * Weekly study for one course: the usual reading and review, or the week's lessons when they need
 * more (at the student's learned pace). Never less than the usual amount.
 */
export function weeklyStudyHours(input: PlannerInput, course: Course, weekStart: ISODate): number {
  const usual = upkeepHours(input, course, weekStart);
  const lessons = lessonsInWeek(input, course.id, weekStart).reduce((h, l) => h + l.hours, 0) * paceFor(input, 'upkeep');
  return Math.max(usual, Math.round(lessons * 4) / 4);
}

/** "FNCE 341 study: Lecture 7 slides", "… + 2 more", or "FNCE 341 weekly coursework". */
export function weeklyStudyLabel(input: PlannerInput, course: Course, weekStart: ISODate): string {
  const lessons = lessonsInWeek(input, course.id, weekStart);
  if (lessons.length === 0) return `${course.code} weekly coursework`;
  return `${course.code} study: ${lessons[0].title}${lessons.length > 1 ? ` + ${lessons.length - 1} more` : ''}`;
}

function upkeepItems(input: PlannerInput): WorkItem[] {
  return termWeeks(input).flatMap((week) =>
    input.courses.flatMap((course): WorkItem[] => {
      const hours = weeklyStudyHours(input, course, week);
      if (hours <= 0) return [];
      return [{
        taskId: `upkeep:${course.id}:${week}`,
        kind: 'upkeep',
        label: weeklyStudyLabel(input, course, week),
        hours,
        dueDate: addDays(week, WEEKLY_LEAD_DAYS),
        dueAt: null,
        leadDays: WEEKLY_LEAD_DAYS,
        days: [{ date: inTerm(input, week), hours }],
      }];
    }),
  );
}

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Catch-up for each class the student said they missed: about the class's length, spread from the
 * day after it to the course's next class (at least 3 days). Named after that week's lecture when
 * Juggle has it. The id starts `upkeep:<courseId>:` so it counts as that course's weekly work.
 */
function catchUpItems(input: PlannerInput): WorkItem[] {
  return missedClasses(input).map((m): WorkItem => {
    const lesson = (input.lessons ?? []).find((l) => l.courseId === m.course.id && l.week === mondayOf(m.date));
    const day = WEEKDAY_NAMES[daysBetween(mondayOf(m.date), m.date)] ?? '';
    const hours = Math.round(m.hours * paceFor(input, 'upkeep') * 4) / 4;
    const lead = Math.max(1, daysBetween(m.date, m.dueDate));
    return {
      taskId: `upkeep:${m.course.id}:catchup-${m.date}-${m.slot.start.replace(':', '')}`,
      kind: 'upkeep',
      label: `${m.course.code} catch-up: ${lesson ? lesson.title : `${day} class`}`,
      hours,
      dueDate: m.dueDate,
      dueAt: null,
      leadDays: lead,
      days: rampDays(m.dueDate, lead, hours).map((d) => ({ ...d, date: inTerm(input, d.date) })),
    };
  });
}

/**
 * "ATB Financial application", or for a goal placeholder (company "TBD" until the student names one)
 * "Internship application 3 of 10", so study blocks never read "TBD application".
 */
export function applicationLabel(a: Pick<ApplicationTask, 'company' | 'role'>): string {
  const company = a.company.trim();
  if (company && company.toUpperCase() !== 'TBD') return `${company} application`;
  const role = a.role.trim();
  if (/^application \d+ of \d+$/i.test(role)) return `Internship ${role.charAt(0).toLowerCase()}${role.slice(1)}`;
  return role ? `${role} application` : 'Internship application';
}

/**
 * Applications not yet sent, spread evenly over the week before the deadline. With an apply-by day
 * before the deadline, over the few days before that instead: the plan aims to have it sent by the
 * end of that day, and the deadline stays the limit when there is no room (or the day has passed).
 */
function applicationItems(input: PlannerInput): WorkItem[] {
  // Done applying (got the internship): no more application prep is planned.
  if (recruitingDone(input)) return [];
  return input.applications
    .filter((a) => !SUBMITTED_STAGES.has(a.stage) && !a.submittedAt)
    .map((a): WorkItem => {
      const dueDate = a.deadline
        ? localDateOf(a.deadline, zoneOf(input))
        : addDays(input.semesterStart, ROLLING_DAYS);
      const hours = a.hours * paceFor(input, 'application');
      const target = a.applyBy && a.applyBy < dueDate ? addDays(a.applyBy, 1) : undefined;
      const lead = target ? APPLY_BY_LEAD_DAYS : APPLICATION_LEAD_DAYS;
      const spreadEnd = target ?? dueDate;
      return {
        taskId: `app:${a.id}`,
        kind: 'application',
        label: applicationLabel(a),
        hours,
        dueDate,
        dueAt: a.deadline || null,
        leadDays: daysBetween(spreadEnd, dueDate) + lead,
        ...(target ? { targetDate: target } : {}),
        days: Array.from({ length: lead }, (_, k) => ({
          date: inTerm(input, addDays(spreadEnd, k - lead)),
          hours: hours / lead,
        })),
      };
    });
}

/** Weekly recruiting time (networking, searching) while a career goal is running. */
function bufferItems(input: PlannerInput): WorkItem[] {
  const ends = input.goals.filter((g) => g.type === 'career').map((g) => g.endDate);
  if (ends.length === 0) return [];
  const lastEnd = ends.reduce((a, b) => (a > b ? a : b));
  const done = recruitingDone(input)?.doneAt;
  return termWeeks(input)
    // Weeks that end before the student said they're done keep their recruiting time; none after.
    .filter((week) => week <= lastEnd && (!done || addDays(week, 7) <= done))
    .map((week) => ({
      taskId: `buffer:${week}`,
      kind: 'buffer',
      label: 'Recruiting time',
      hours: RECRUITING_BUFFER_H,
      dueDate: addDays(week, WEEKLY_LEAD_DAYS),
      dueAt: null,
      leadDays: WEEKLY_LEAD_DAYS,
      days: [{ date: inTerm(input, week), hours: RECRUITING_BUFFER_H }],
    }));
}

/** Every piece of work in the semester. Hours carried over from check-ins arrive with Task 5. */
export function buildWorkItems(input: PlannerInput): WorkItem[] {
  return [...prepItems(input), ...upkeepItems(input), ...catchUpItems(input), ...applicationItems(input), ...bufferItems(input)];
}
