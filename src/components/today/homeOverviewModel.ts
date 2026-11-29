import { cutoffsFor, gradeOutlook } from '../../logic/gradePlan';
import { DEFAULT_TIMEZONE, formatHours, todayIso, toLocalDate, weekStartOf } from '../../lib/format';
import type { IconName } from '../ui';
import type { PlannerInput, ScheduleResult, WeekLoad } from '../../types';
import { weekHeadline } from '../radar/weekHeadline';
import { unplacedHours } from '../radar/weeksAhead';

export type PaceKind = 'behind' | 'unplaced' | 'crunch' | 'shift_check' | 'busy' | 'on_track' | 'setup';

export interface PaceSignal {
  kind: PaceKind;
  icon: IconName;
  title: string;
  detail: string;
  nudge: string;
  action: string;
  href: string;
}

export interface HomeOverview {
  completedCourseItems: number;
  openCourseItems: number;
  courseItemTotal: number;
  gpaEstimate: number | null;
  pace: PaceSignal;
}

const openApplication = (app: PlannerInput['applications'][number]) => app.stage === 'researching' && !app.submittedAt;

function applicationDate(app: PlannerInput['applications'][number], tz: string): string {
  const deadline = toLocalDate(app.deadline, tz);
  return app.applyBy && app.applyBy < deadline ? app.applyBy : deadline;
}

/** Map an interim course average onto a rough 4.0 estimate using that course's saved A/B/C targets. */
function estimateCoursePoints(mark: number, cutoffs: ReturnType<typeof cutoffsFor>): number {
  const interpolate = (value: number, low: number, high: number, lowPoints: number, highPoints: number) =>
    high > low ? lowPoints + ((value - low) / (high - low)) * (highPoints - lowPoints) : highPoints;
  if (mark >= cutoffs.A) return interpolate(Math.min(mark, 100), cutoffs.A, 100, 3.7, 4);
  if (mark >= cutoffs.B) return interpolate(mark, cutoffs.B, cutoffs.A, 3, 3.7);
  if (mark >= cutoffs.C) return interpolate(mark, cutoffs.C, cutoffs.B, 2, 3);
  return cutoffs.C > 0 ? Math.max(0, (mark / cutoffs.C) * 2) : 0;
}

/** Honest Home metrics and a calm pace signal, based on the same forecast as Crunch Radar. */
export function homeOverview(input: PlannerInput, schedule: ScheduleResult | null, weeks: WeekLoad[]): HomeOverview {
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const today = todayIso(tz);
  const marked = new Set(input.grades.map((grade) => grade.deliverableId));
  const courseItems = input.courses.flatMap((course) => course.deliverables);
  const completedCourseItems = courseItems.filter((item) => item.status === 'done' || marked.has(item.id)).length;
  const openCourseItems = Math.max(0, courseItems.length - completedCourseItems);
  const openCourseWork = courseItems.filter((item) => item.status !== 'done' && !marked.has(item.id));

  const overdueCourse = openCourseWork.filter((item) => item.due && item.status === 'scheduled' && toLocalDate(item.due, tz) < today).length;
  const overdueApplications = input.applications.filter((app) => openApplication(app) && applicationDate(app, tz) < today).length;
  const overdue = overdueCourse + overdueApplications;

  const graded = input.courses
    .map((course) => ({ course, average: gradeOutlook(course, input.grades, 0).currentPct }))
    .filter((row): row is { course: PlannerInput['courses'][number]; average: number } => row.average !== null);
  const credits = graded.reduce((sum, row) => sum + (row.course.credits > 0 ? row.course.credits : 1), 0);
  const gpaEstimate = credits > 0
    ? graded.reduce((sum, row) => sum + estimateCoursePoints(row.average, cutoffsFor(input, row.course.id)) * (row.course.credits > 0 ? row.course.credits : 1), 0) / credits
    : null;
  const currentWeek = weekStartOf(today, tz);
  const unplaced = unplacedHours(schedule);

  let pace: PaceSignal;
  if (overdue > 0) {
    pace = {
      kind: 'behind',
      icon: 'clock',
      title: overdue === 1 ? '1 open item is past its date' : `${overdue} open items are past their dates`,
      detail: 'A course item or application still shows as open after its planned date.',
      nudge: 'Update anything you already finished, then choose one next step.',
      action: 'Review open items',
      href: '/today',
    };
  } else if (unplaced > 0) {
    pace = {
      kind: 'unplaced',
      icon: 'calendar',
      title: `${formatHours(unplaced)} of work needs a place`,
      detail: 'Some planned work could not fit into the time currently available.',
      nudge: 'The Crunch Radar can show options for making room.',
      action: 'Find room in the plan',
      href: '/radar',
    };
  } else if (weeks.length === 0) {
    const hasCourseItems = courseItems.length > 0;
    pace = {
      kind: 'setup',
      icon: 'calendar',
      title: hasCourseItems ? 'Your workload forecast is not available yet' : 'Add course dates for a workload forecast',
      detail: hasCourseItems
        ? 'Check that your term dates and course due dates are current.'
        : 'Once course items have dates, Juggle can flag busy weeks before they arrive.',
      nudge: hasCourseItems ? 'You can still review and update your course plan.' : 'A few key dates are enough to get started.',
      action: 'Review courses',
      href: '/courses',
    };
  } else {
    const headline = weekHeadline(weeks, currentWeek);
    if (headline.fix?.kind === 'overload') {
      pace = {
        kind: 'crunch',
        icon: 'alert',
        title: headline.title,
        detail: headline.detail,
        nudge: 'Moving one task earlier can make that week feel lighter.',
        action: 'See ways to rebalance',
        href: `/radar?week=${headline.fix.weekStart}`,
      };
    } else if (headline.fix?.kind === 'cap') {
      pace = {
        kind: 'shift_check',
        icon: 'alert',
        title: 'Check a shift-heavy week',
        detail: headline.detail,
        nudge: 'Check that the shift hours and dates in your plan are current.',
        action: 'Open that week',
        href: `/week?week=${headline.fix.weekStart}`,
      };
    } else if (headline.icon === 'tight') {
      const busy = weeks.find((week) => week.status === 'amber');
      pace = {
        kind: 'busy',
        icon: 'tight',
        title: headline.title,
        detail: headline.detail,
        nudge: 'A small early start can leave more room later in the week.',
        action: 'Look at that week',
        href: busy ? `/week?week=${busy.weekStart}` : '/week',
      };
    } else {
      pace = {
        kind: 'on_track',
        icon: 'check-circle',
        title: 'Your upcoming work fits the time you set aside',
        detail: 'No past-due open items or overloaded weeks show in the current plan.',
        nudge: completedCourseItems > 0
          ? `${completedCourseItems} course ${completedCourseItems === 1 ? 'item is' : 'items are'} already marked complete. Keep going one step at a time.`
          : 'A short first session can build momentum while keeping room for the rest of your week.',
        action: 'View this week',
        href: '/week',
      };
    }
  }

  return {
    completedCourseItems,
    openCourseItems,
    courseItemTotal: courseItems.length,
    gpaEstimate,
    pace,
  };
}
