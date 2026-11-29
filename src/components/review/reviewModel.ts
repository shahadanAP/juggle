/**
 * Pure helpers for the weekly review (FR-10): which week, its blocks grouped by task, the review object,
 * what changed in the learned pace (in words), and which blocks stay put when the plan is rebuilt.
 */
import { DateTime } from 'luxon';
import { applicationName } from '../../lib/applications';
import { courseIdForTask } from '../../lib/courseColor';
import { formatPercent, hoursBetween, toLocalDate, weekStartOf } from '../../lib/format';
import type { CheckIn, Course, ISODate, ISODateTime, PaceKey, PlanBlock, PlannerInput, RebalanceDiff, ScheduleResult, WeeklyReview } from '../../types';
import { semesterWeeks, tzOf } from '../week/weekModel';

export type ReviewAnswer = WeeklyReview['results'][string];

/** The three answers, in the order shown, each with its word and icon. */
export const ANSWERS = [
  { value: 'done', label: 'Done', icon: 'check' },
  { value: 'partial', label: 'Partial', icon: 'tight' },
  { value: 'skipped', label: 'Skipped', icon: 'arrow-right' },
] as const satisfies readonly { value: ReviewAnswer; label: string; icon: string }[];

export interface TaskGroup {
  taskId: string;
  title: string;
  blocks: PlanBlock[];
  plannedH: number;
}

/** Plan blocks in one local week, by start. */
export function blocksInWeek(schedule: ScheduleResult | null, weekStart: ISODate, tz: string): PlanBlock[] {
  return (schedule?.blocks ?? [])
    .filter((b) => weekStartOf(toLocalDate(b.start, tz), tz) === weekStart)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/** The week's blocks that have ended by `now` (ms): only those can be reviewed. */
export function endedBlocks(schedule: ScheduleResult | null, weekStart: ISODate, tz: string, now: number): PlanBlock[] {
  return blocksInWeek(schedule, weekStart, tz).filter((b) => Date.parse(b.end) <= now);
}

export function taskGroups(blocks: PlanBlock[]): TaskGroup[] {
  const map = new Map<string, TaskGroup>();
  for (const b of blocks) {
    const g = map.get(b.taskId) ?? { taskId: b.taskId, title: b.title, blocks: [], plannedH: 0 };
    g.blocks.push(b);
    g.plannedH = Math.round((g.plannedH + hoursBetween(b.start, b.end)) * 100) / 100;
    map.set(b.taskId, g);
  }
  return [...map.values()];
}

export function reviewFor(input: PlannerInput, weekStart: ISODate): WeeklyReview | null {
  return input.weeklyReviews.find((r) => r.weekStart === weekStart) ?? null;
}

/** Semester weeks up to the current one that have blocks or a saved review, newest first. */
export function reviewableWeeks(input: PlannerInput, schedule: ScheduleResult | null, today: ISODate): ISODate[] {
  const tz = tzOf(input);
  const current = weekStartOf(today, tz);
  const withBlocks = new Set((schedule?.blocks ?? []).map((b) => weekStartOf(toLocalDate(b.start, tz), tz)));
  return semesterWeeks(input)
    .filter((w) => w <= current && (withBlocks.has(w) || reviewFor(input, w) !== null))
    .reverse();
}

export function isSunday(date: ISODate): boolean {
  return DateTime.fromISO(date, { zone: 'utc' }).weekday === 7;
}

/**
 * On Sundays this week; otherwise the latest finished week, or this week if it's the only one.
 * A week that still needs a review wins over one that's done: a finished week first, then this week,
 * so the screen never opens on an old reviewed week while this week has blocks to tick off.
 */
export function defaultReviewWeek(
  weeks: ISODate[],
  today: ISODate,
  isReviewed: (week: ISODate) => boolean = () => false,
): ISODate | null {
  const current = DateTime.fromISO(today, { zone: 'utc' }).startOf('week').toISODate() ?? today;
  const open = weeks.filter((w) => !isReviewed(w));
  if (!isSunday(today)) {
    const finished = open.find((w) => w < current);
    if (finished) return finished;
  }
  return open[0] ?? weeks.find((w) => w < current) ?? weeks[0] ?? null;
}

const FROM_CHECKIN: Record<CheckIn['results'][string], ReviewAnswer> = { done: 'done', partly: 'partial', not_done: 'skipped' };

/**
 * Start from what's already known: blocks marked done, and check-ins from the block's own day. (A check-in
 * can move a block to a later day with the same id; the old answer says nothing about the new time.)
 */
export function prefillAnswers(input: PlannerInput, blocks: PlanBlock[]): Record<string, ReviewAnswer> {
  const tz = tzOf(input);
  const out: Record<string, ReviewAnswer> = {};
  for (const b of blocks) {
    const day = toLocalDate(b.start, tz);
    const answer = input.checkins.filter((c) => c.date === day && c.results[b.id]).at(-1)?.results[b.id];
    if (b.done) out[b.id] = 'done';
    else if (answer) out[b.id] = FROM_CHECKIN[answer];
  }
  return out;
}

/** Hours only count for a task the student worked on (at least one block done or partial). */
export function countsHours(group: TaskGroup, answers: Record<string, ReviewAnswer | undefined>): boolean {
  return group.blocks.some((b) => answers[b.id] === 'done' || answers[b.id] === 'partial');
}

/** Planned hours of the blocks answered done or partial (blank and skipped ones aren't counted). */
export function answeredHours(group: TaskGroup, answers: Record<string, ReviewAnswer | undefined>): number {
  const worked = group.blocks.filter((b) => answers[b.id] === 'done' || answers[b.id] === 'partial');
  return Math.round(worked.reduce((s, b) => s + hoursBetween(b.start, b.end), 0) * 100) / 100;
}

/** A typed hours value, or null when it isn't a sensible number (0–100 h). */
export function parseHours(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

export function buildReview(
  weekStart: ISODate,
  groups: TaskGroup[],
  answers: Record<string, ReviewAnswer | undefined>,
  hours: Record<string, string>,
): WeeklyReview {
  const results: WeeklyReview['results'] = {};
  const actualHours: WeeklyReview['actualHours'] = {};
  for (const g of groups) {
    for (const b of g.blocks) {
      const a = answers[b.id];
      if (a) results[b.id] = a;
    }
    if (countsHours(g, answers)) actualHours[g.taskId] = parseHours(hours[g.taskId] ?? '') ?? answeredHours(g, answers);
  }
  return { weekStart, results, actualHours };
}

// ---------- learned pace ----------

export const PACE_LABEL: Record<PaceKey, string> = {
  quiz: 'Quizzes',
  assignment: 'Assignments',
  case_report: 'Case reports',
  project: 'Projects',
  midterm: 'Midterms',
  final: 'Finals',
  upkeep: 'Weekly course work',
  application: 'Applications',
};

/** Which estimate a task belongs to (task ids per the scheduler contract), or null when pace doesn't apply. */
export function paceKeyOf(input: PlannerInput, taskId: string): PaceKey | null {
  if (taskId.startsWith('upkeep:')) return 'upkeep';
  if (taskId.startsWith('app:')) return 'application';
  if (taskId.startsWith('prep:')) {
    const id = taskId.slice('prep:'.length);
    for (const c of input.courses) for (const d of c.deliverables) if (d.id === id) return d.type;
  }
  return null;
}

export interface PaceChange {
  key: PaceKey;
  from: number;
  to: number;
}

export function paceChanges(before: PlannerInput['pace'], after: PlannerInput['pace']): PaceChange[] {
  return (Object.keys(PACE_LABEL) as PaceKey[])
    .map((key) => ({ key, from: before[key] ?? 1, to: after[key] ?? 1 }))
    .filter((c) => Math.abs(c.to - c.from) > 1e-6);
}

/** 1 → "the standard time"; 1.15 → "15% more than standard"; 0.9 → "10% less than standard". */
export function paceWords(multiplier: number): string {
  const diff = multiplier - 1;
  if (Math.round(Math.abs(diff) * 100) === 0) return 'the standard time';
  return `${formatPercent(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than standard`;
}

/** "About as planned" / "30% longer than planned" / "10% shorter than planned". */
export function accuracyWords(plannedH: number, actualH: number): string {
  if (plannedH <= 0) return 'No planned hours to compare with.';
  const diff = actualH / plannedH - 1;
  if (Math.abs(diff) < 0.05) return 'About as planned.';
  return `${formatPercent(Math.abs(diff))} ${diff > 0 ? 'longer' : 'shorter'} than planned.`;
}

// ---------- rebuilding the plan ----------

/** Ticked-off blocks become done (and un-ticked ones open again); unanswered blocks stay as they were. */
export function markDone(schedule: ScheduleResult, results: WeeklyReview['results']): ScheduleResult {
  return {
    ...schedule,
    blocks: schedule.blocks.map((b) => {
      const a = results[b.id];
      return a && b.done !== (a === 'done') ? { ...b, done: a === 'done' } : b;
    }),
  };
}

/**
 * Blocks that stay exactly where they are when estimates change: done, pinned and past (or started)
 * blocks, and every future block whose estimate didn't change. Only the affected tasks are replanned.
 */
export function lockedForPace(input: PlannerInput, schedule: ScheduleResult, changed: PaceChange[], now: ISODateTime): PlanBlock[] {
  const keys = new Set(changed.map((c) => c.key));
  return schedule.blocks.filter((b) => {
    if (b.done || b.pinned || Date.parse(b.start) < Date.parse(now)) return true;
    const key = paceKeyOf(input, b.taskId);
    return key === null || !keys.has(key);
  });
}

/** True when every locked block is still in the plan, at the same time. */
export function keepsLocked(next: ScheduleResult, locked: PlanBlock[]): boolean {
  const byId = new Map(next.blocks.map((b) => [b.id, b]));
  return locked.every((l) => {
    const b = byId.get(l.id);
    return !!b && Date.parse(b.start) === Date.parse(l.start) && Date.parse(b.end) === Date.parse(l.end);
  });
}

/** What changed between two schedules, by block id. */
export function scheduleDiff(before: ScheduleResult, after: ScheduleResult): RebalanceDiff {
  const old = new Map(before.blocks.map((b) => [b.id, b]));
  const ids = new Set(after.blocks.map((b) => b.id));
  const diff: RebalanceDiff = { moved: [], added: [], removed: before.blocks.filter((b) => !ids.has(b.id)), protectedTouched: false };
  for (const b of after.blocks) {
    const o = old.get(b.id);
    if (!o) diff.added.push(b);
    else if (Date.parse(o.start) !== Date.parse(b.start) || Date.parse(o.end) !== Date.parse(b.end)) {
      diff.moved.push({ blockId: b.id, title: b.title, from: { start: o.start, end: o.end }, to: { start: b.start, end: b.end } });
    }
  }
  return diff;
}

// ---------- by course ----------

export interface CourseGroup {
  /** A course id, or 'applications' / 'other' for work that belongs to no course. */
  id: string;
  code: string;
  course: Course | null;
  groups: TaskGroup[];
}

const groupId = (input: PlannerInput, taskId: string): string =>
  courseIdForTask(taskId, input.courses) ?? (taskId.replace(/^(carry:)+/, '').startsWith('app:') ? 'applications' : 'other');

/** The week's tasks under their course. Every course is listed, even with nothing planned. */
export function courseGroups(input: PlannerInput, groups: TaskGroup[]): CourseGroup[] {
  const mine = (id: string) => groups.filter((g) => groupId(input, g.taskId) === id);
  const courses = input.courses.map((c): CourseGroup => ({ id: c.id, code: c.code, course: c, groups: mine(c.id) }));
  const rest = (
    [
      ['applications', 'Applications'],
      ['other', 'Other'],
    ] as const
  ).map(([id, code]): CourseGroup => ({ id, code, course: null, groups: mine(id) }));
  return [...courses, ...rest.filter((r) => r.groups.length > 0)];
}

/** The next thing due for this card: a graded item for a course, a deadline for applications. */
export function nextDue(input: PlannerInput, group: CourseGroup, today: ISODate): { title: string; at: ISODateTime; weightPct?: number } | null {
  const tz = tzOf(input);
  const items = group.course
    ? group.course.deliverables.flatMap((d) => (d.due && d.status === 'scheduled' ? [{ title: d.title, at: d.due, weightPct: d.weightPct }] : []))
    : group.id === 'applications'
      ? input.applications.flatMap((a) => (a.deadline && a.stage === 'researching' && !a.submittedAt ? [{ title: applicationName(a), at: a.deadline }] : []))
      : [];
  return items.filter((i) => toLocalDate(i.at, tz) >= today).sort((a, b) => a.at.localeCompare(b.at))[0] ?? null;
}

/** Hours the student has recorded for this card across every saved review. */
export function loggedHours(input: PlannerInput, id: string): number {
  const total = input.weeklyReviews
    .flatMap((r) => Object.entries(r.actualHours))
    .filter(([taskId]) => groupId(input, taskId) === id)
    .reduce((sum, [, h]) => sum + h, 0);
  return Math.round(total * 10) / 10;
}

// ---------- one question at a time ----------

export type ReviewStep =
  | { key: string; kind: 'session'; card: CourseGroup; group: TaskGroup; block: PlanBlock }
  | { key: string; kind: 'hours'; card: CourseGroup; group: TaskGroup };

/** The questions in order: course by course, each task's sessions and then, if it was worked on, its hours. */
export function reviewSteps(cards: CourseGroup[], answers: Record<string, ReviewAnswer | undefined>): ReviewStep[] {
  return cards.flatMap((card) =>
    card.groups.flatMap((group): ReviewStep[] => [
      ...group.blocks.map((block): ReviewStep => ({ key: `s:${block.id}`, kind: 'session', card, group, block })),
      ...(countsHours(group, answers) ? [{ key: `h:${group.taskId}`, kind: 'hours' as const, card, group }] : []),
    ]),
  );
}
