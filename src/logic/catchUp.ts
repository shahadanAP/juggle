// How long flexible work stays worth doing, and how much of it one week can take on top of its own.
import type { PlanBlock, PlannerInput } from '../types/index.js';
import { weeklyStudyHours } from './demand.js';
import type { SchedulerTask } from './tasks.js';
import { elapsedHours, instantMs, localDateOf, mondayOf, plusDays, toIso, zoneOf } from './time.js';
import { isFlexible } from './weights.js';

const baseId = (taskId: string) => taskId.replace(/^(carry:)+/, '');

const readingCourses = new Map<string, string | null>();
/** The course a weekly reading task belongs to, or null. Remembered, as the scheduler asks often. */
function readingCourse(taskId: string): string | null {
  let course = readingCourses.get(taskId);
  if (course === undefined) {
    course = baseId(taskId).startsWith('upkeep:') ? baseId(taskId).split(':')[1] : null;
    if (readingCourses.size > 100_000) readingCourses.clear();
    readingCourses.set(taskId, course);
  }
  return course;
}

/**
 * The latest a task is still worth doing. Reading supports the course's next graded item, so it may
 * move until then; recruiting time until the next application deadline. With neither ahead, it has
 * the following week. Work with a hard deadline can't move at all.
 */
export function usefulUntil(input: PlannerInput, task: SchedulerTask): number {
  if (!isFlexible(task.id)) return task.dueMs;
  const course = readingCourse(task.id);
  const ahead = (
    course
      ? (input.courses.find((c) => c.id === course)?.deliverables ?? []).filter((d) => d.status === 'scheduled').map((d) => d.due)
      : input.applications.filter((a) => a.stage === 'researching' && !a.submittedAt).map((a) => a.deadline)
  )
    .flatMap((due) => (due ? [instantMs(due)] : []))
    .filter((ms) => ms > task.dueMs);
  return ahead.length > 0 ? Math.min(...ahead) : plusDays(task.dueMs, 7, zoneOf(input));
}

/**
 * True when the week at `startMs` already holds one extra week of this course's reading, so more
 * would pile up. Work other than reading is never held back here.
 */
export function weekIsFull(input: PlannerInput, blocks: PlanBlock[], due: ReadonlyMap<string, number>, task: SchedulerTask, startMs: number, hours: number): boolean {
  const course = readingCourse(task.id);
  const found = input.courses.find((c) => c.id === course);
  if (!found) return false;
  const zone = zoneOf(input);
  // Late reading of this course in the same week, added up in block order. The week is only worked
  // out once a late block turns up.
  let week: string | null = null;
  let late = 0;
  for (const b of blocks) {
    if (readingCourse(b.taskId) !== course || !(instantMs(b.end) > (due.get(b.taskId) ?? Infinity))) continue;
    week ??= mondayOf(localDateOf(toIso(startMs), zone));
    if (mondayOf(localDateOf(b.start, zone)) === week) late += elapsedHours(instantMs(b.start), instantMs(b.end));
  }
  // At least one session may always catch up, however light the course.
  return late > 0 && week !== null && late + hours > Math.ceil(weeklyStudyHours(input, found, week) * 2) / 2;
}
