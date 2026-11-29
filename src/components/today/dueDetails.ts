// Everything worth knowing about one deadline, worked out from the plan.
import { courseStatus, gradeMessage } from '../grades/gradeText';
import { applicationName } from '../../lib/applications';
import { hoursBetween } from '../../lib/format';
import { cutoffsFor } from '../../logic/gradePlan';
import type { ApplicationTask, Course, DeliverableType, PlanBlock, PlannerInput, ScheduleResult } from '../../types';
import type { IconName } from '../ui';
import type { Category } from '../week/category';
import { capFirst } from './nextUpText';
import type { DueItem } from './todayModel';

export type DueGroup = 'tests' | 'coursework' | 'applications';

export const GROUP_LABEL: Record<DueGroup, string> = { tests: 'Tests', coursework: 'Coursework', applications: 'Applications' };
/** Each group borrows a category colour, so the same colour means the same kind of work everywhere. */
export const GROUP_COLOR: Record<DueGroup, Category> = { tests: 'class', coursework: 'study', applications: 'apply' };

export const TYPE: Record<DeliverableType, { label: string; group: DueGroup; icon: IconName }> = {
  midterm: { label: 'Midterm', group: 'tests', icon: 'alert' },
  final: { label: 'Final exam', group: 'tests', icon: 'alert' },
  quiz: { label: 'Quiz', group: 'tests', icon: 'bolt' },
  assignment: { label: 'Assignment', group: 'coursework', icon: 'upload' },
  case_report: { label: 'Case report', group: 'coursework', icon: 'copy' },
  project: { label: 'Project', group: 'coursework', icon: 'users' },
};

export interface DueDetail {
  due: DueItem;
  title: string; // without the repeated course code
  typeLabel: string;
  group: DueGroup;
  icon: IconName;
  course?: Course;
  weightPct?: number;
  sharePct?: number;
  application?: ApplicationTask;
  blocks: PlanBlock[]; // study or application time still on the plan for it
  plannedHours: number;
  /** A midterm or final: the due time is when the student sits down to write it. */
  exam: boolean;
}

/** What the marks so far mean for the course target, using the student's own cut-offs. */
export function gradeNote(course: Course, input: PlannerInput): { title: string; detail?: string } {
  const cutoffs = cutoffsFor(input, course.id);
  return gradeMessage(course, courseStatus(course, input.grades, cutoffs[course.targetBand]), input.grades, cutoffs);
}

const bare = (taskId: string) => taskId.replace(/^(carry:)+/, '').split('#')[0];

export function dueDetail(due: DueItem, input: PlannerInput, schedule: ScheduleResult | null, now: string): DueDetail {
  const [kind, id] = [due.key.slice(0, 1), due.key.slice(2)];
  const isApp = kind === 'a' || kind === 'b'; // b = the day the student chose to apply by
  const taskId = isApp ? `app:${id}` : `prep:${id}`;
  const blocks = (schedule?.blocks ?? []).filter((b) => bare(b.taskId) === taskId && !b.done && Date.parse(b.end) > Date.parse(now));
  const plannedHours = blocks.reduce((sum, b) => sum + hoursBetween(b.start, b.end), 0);
  const base = { due, blocks, plannedHours, exam: false };
  if (isApp) {
    const application = input.applications.find((a) => a.id === id);
    const typeLabel = kind === 'b' ? 'Your apply-by day' : 'Application';
    const title = kind === 'b' ? due.title : application ? applicationName(application) : due.title;
    return { ...base, title, typeLabel, group: 'applications', icon: 'briefcase', application };
  }
  const course = input.courses.find((c) => c.deliverables.some((d) => d.id === id));
  const item = course?.deliverables.find((d) => d.id === id);
  const type = TYPE[item?.type ?? 'assignment'];
  const title = course && due.title.startsWith(`${course.code} `) ? capFirst(due.title.slice(course.code.length + 1)) : due.title;
  return { ...base, exam: item?.type === 'midterm' || item?.type === 'final', title, typeLabel: type.label, group: type.group, icon: type.icon, course, weightPct: item?.weightPct, sharePct: item?.userSharePct };
}
