// Course by course: how much work each course still asks for, and which one needs the most attention
// right now. The score is plain and explained to the student: planned study hours in the next few
// weeks, plus double for hours that can't be placed, plus a bump when something is due within a week.
import type { Course, ISODate, PlannerInput, ScheduleResult } from '../types/index.js';
import { gradeOutlook, targetPct } from './gradePlan.js';
import { groupOf } from './methods.js';
import { instantMs, localDateOf, zoneOf } from './time.js';

const H = 3_600_000;
const DAY = 86_400_000;

export interface NextDue {
  title: string;
  date: ISODate;
  daysLeft: number;
  weightPct: number;
  exam: boolean;
}

export interface CourseWork {
  course: Course;
  /** Study hours planned for it from now through the horizon. */
  plannedH: number;
  /** Study hours already done this term. */
  doneH: number;
  /** Hours the plan can't place for it yet. */
  unplacedH: number;
  /** Hours of class a week. */
  classH: number;
  /** Deadlines still ahead, and how many have no date yet. */
  open: number;
  tba: number;
  next: NextDue | null;
  /** Mark so far (null before the first one), the target, and the mark needed on what is left. */
  markPct: number | null;
  targetPct: number;
  neededPct: number | null;
  /** Higher means it needs more attention. */
  score: number;
  /** One short sentence for each reason it ranks where it does. */
  reasons: string[];
}

export const HORIZON_WEEKS = 3;

/** Every course, most in need of work first (ties go to the one due soonest, then by code). */
export function courseWork(input: PlannerInput, schedule: ScheduleResult | null, nowMs: number, weeks = HORIZON_WEEKS): CourseWork[] {
  const zone = zoneOf(input);
  const untilMs = nowMs + weeks * 7 * DAY;
  const today = localDateOf(new Date(nowMs).toISOString(), zoneOf(input));
  const horizonEnd = localDateOf(new Date(untilMs).toISOString(), zoneOf(input));
  const planned = new Map<string, number>();
  const done = new Map<string, number>();
  const unplaced = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const b of schedule?.blocks ?? []) {
    if (b.kind === 'buffer') continue;
    const course = groupOf(input, b.taskId);
    const hours = (instantMs(b.end) - instantMs(b.start)) / H;
    if (b.done) add(done, course, hours);
    else if (instantMs(b.end) > nowMs && instantMs(b.start) < untilMs) add(planned, course, hours);
  }
  for (const u of schedule?.unplaced ?? []) add(unplaced, groupOf(input, u.taskId), u.hours);

  const rows = input.courses.map((course): CourseWork => {
    const open = course.deliverables.filter((d) => d.status === 'scheduled' && d.due && instantMs(d.due) >= nowMs);
    const soonest = [...open].sort((a, b) => instantMs(a.due!) - instantMs(b.due!))[0];
    const next: NextDue | null = soonest
      ? {
          title: soonest.title,
          date: localDateOf(soonest.due!, zone),
          daysLeft: Math.max(0, Math.floor((instantMs(soonest.due!) - nowMs) / DAY)),
          weightPct: soonest.weightPct,
          exam: soonest.type === 'midterm' || soonest.type === 'final',
        }
      : null;
    const target = targetPct(input, course);
    const outlook = gradeOutlook(course, input.grades, target);
    // Weekly class hours in the weeks ahead: a block-week course that is over (or not started) adds none.
    const classH = course.classMeetings.filter((s) => (!s.until || s.until >= today) && (!s.from || s.from <= horizonEnd)).reduce((sum, s) => {
      const [sh, sm] = s.start.split(':').map(Number);
      const [eh, em] = s.end.split(':').map(Number);
      return sum + (eh * 60 + em - (sh * 60 + sm)) / 60;
    }, 0);
    const plannedH = planned.get(course.id) ?? 0;
    const unplacedH = unplaced.get(course.id) ?? 0;
    const soon = next !== null && next.daysLeft <= 7;
    const reasons: string[] = [];
    if (plannedH > 0) reasons.push(`${round(plannedH)} h of study planned in the next ${weeks} weeks`);
    if (unplacedH > 0) reasons.push(`${round(unplacedH)} h can't be placed yet`);
    if (next && soon) reasons.push(`${next.title} ${next.daysLeft === 0 ? 'is due today' : `is due in ${next.daysLeft} day${next.daysLeft === 1 ? '' : 's'}`}`);
    return {
      course,
      plannedH,
      doneH: done.get(course.id) ?? 0,
      unplacedH,
      classH,
      open: open.length,
      tba: course.deliverables.filter((d) => d.status === 'TBA').length,
      next,
      markPct: outlook.currentPct,
      targetPct: target,
      neededPct: outlook.neededPct,
      score: plannedH + 2 * unplacedH + (soon ? 2 : 0),
      reasons,
    };
  });
  return rows.sort((a, b) => b.score - a.score || (a.next?.daysLeft ?? 999) - (b.next?.daysLeft ?? 999) || a.course.code.localeCompare(b.course.code));
}

const round = (n: number) => Math.round(n * 10) / 10;
