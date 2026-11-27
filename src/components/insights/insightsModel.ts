// How the student is doing, worked out from their own check-ins and plan. Calm and specific: it says
// what is going well, where sessions slip, and where the current pace leads, never a streak or a score.
import { courseIdForTask } from '../../lib/courseColor';
import { toLocalDate } from '../../lib/format';
import { addDays } from '../today/todayModel';
import type { Course, ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';

const WINDOW_DAYS = 14;
const SHARE = { done: 1, partly: 0.5, not_done: 0 } as const;

export interface FollowThrough {
  answered: number; // check-in answers in the window
  rate: number; // 0..1, partly counts as half
}

export interface CourseSlip {
  course: Course;
  answered: number;
  rate: number;
}

export interface Projection {
  title: string; // e.g. 'FNCE 341 Midterm'
  due: ISODateTime;
  doneHours: number; // prep already checked in as done ("partly" counts half); unanswered past sessions don't count
  plannedHours: number; // sessions still on the plan before it
  missingHours: number; // hours that don't fit yet
  atPaceHours: number | null; // what the recent follow-through would get done; null before any check-in
  /** Under a day to go: no time left to move things, so no "see fixes". */
  lastDay: boolean;
}

export interface DayAnswers {
  date: ISODate;
  results: (keyof typeof SHARE)[];
}

export interface Insights {
  /** The last 14 days, oldest first, with the check-in answers of each. */
  days: DayAnswers[];
  /** Follow-through by course, weakest first. */
  courses: CourseSlip[];
  follow: FollowThrough | null; // null: no check-ins in the window yet
  slip: CourseSlip | null; // the course whose sessions slip most, if notably lower
  projection: Projection | null; // the next test, at the current pace
  applications: { sentThisWeek: number; perWeek: number } | null;
}

const bare = (id: string) => id.replace(/^(carry:)+/, '').split('#')[0];
const hours = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3_600_000;

export function insights(input: PlannerInput, schedule: ScheduleResult | null, now: ISODateTime, tz: string): Insights {
  const today = toLocalDate(now, tz);
  const since: ISODate = addDays(today, -WINDOW_DAYS);
  const answers = input.checkins.filter((c) => c.date > since && c.date <= today).flatMap((c) => Object.entries(c.results));

  const follow = answers.length ? { answered: answers.length, rate: answers.reduce((s, [, a]) => s + SHARE[a], 0) / answers.length } : null;

  const days: DayAnswers[] = Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const date = addDays(since, i + 1);
    return { date, results: input.checkins.filter((c) => c.date === date).flatMap((c) => Object.values(c.results)) };
  });

  let slip: CourseSlip | null = null;
  const courses: CourseSlip[] = [];
  if (follow) {
    const byCourse = new Map<string, number[]>();
    for (const [id, a] of answers) {
      const course = courseIdForTask(id, input.courses);
      if (course) byCourse.set(course, [...(byCourse.get(course) ?? []), SHARE[a]]);
    }
    for (const [id, shares] of byCourse) {
      const rate = shares.reduce((s, x) => s + x, 0) / shares.length;
      const course = input.courses.find((c) => c.id === id);
      if (course) courses.push({ course, answered: shares.length, rate });
      if (course && shares.length >= 1 && rate < follow.rate - 0.2 && (!slip || rate < slip.rate)) slip = { course, answered: shares.length, rate };
    }
    courses.sort((a, b) => a.rate - b.rate || a.course.code.localeCompare(b.course.code));
  }

  // The next midterm or final within three weeks.
  const horizon = Date.parse(now) + 21 * 86_400_000;
  const tests = input.courses
    .flatMap((c) => c.deliverables.filter((d) => (d.type === 'midterm' || d.type === 'final') && d.status === 'scheduled' && d.due).map((d) => ({ c, d })))
    .filter(({ d }) => Date.parse(d.due!) > Date.parse(now) && Date.parse(d.due!) < horizon)
    .sort((a, b) => a.d.due!.localeCompare(b.d.due!));
  let projection: Projection | null = null;
  if (tests.length && schedule) {
    const { c, d } = tests[0];
    const task = `prep:${d.id}`;
    const prep = schedule.blocks.filter((b) => bare(b.taskId) === task);
    const plannedHours = prep.filter((b) => !b.done && Date.parse(b.end) > Date.parse(now)).reduce((s, b) => s + hours(b.start, b.end), 0);
    // Prep already done counts toward what it needs, so finished work never looks like a shortfall.
    const allAnswers = Object.assign({}, ...input.checkins.map((ci) => ci.results)) as Record<string, keyof typeof SHARE>;
    const doneHours = prep
      .filter((b) => b.done || (Date.parse(b.end) <= Date.parse(now) && allAnswers[b.id]))
      .reduce((s, b) => s + hours(b.start, b.end) * (b.done ? 1 : SHARE[allAnswers[b.id]]), 0);
    const missingHours = schedule.unplaced.filter((u) => bare(u.taskId) === task).reduce((s, u) => s + u.hours, 0);
    const lastDay = Date.parse(d.due!) - Date.parse(now) < 86_400_000;
    projection = { title: `${c.code} ${d.title}`, due: d.due!, doneHours, plannedHours, missingHours, atPaceHours: follow ? plannedHours * follow.rate : null, lastDay };
  }

  const goal = input.goals.find((g) => g.type === 'career' && /^\d+ a week$/.test(g.target));
  const weekAgo = Date.parse(now) - 7 * 86_400_000;
  const applications = goal
    ? { perWeek: Number(goal.target.split(' ')[0]), sentThisWeek: input.applications.filter((a) => a.submittedAt && Date.parse(a.submittedAt) > weekAgo).length }
    : null;

  return { days, courses, follow, slip, projection, applications };
}
