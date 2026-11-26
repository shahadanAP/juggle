/**
 * How each kind of item looks on Today and This week. Study blocks wear their course's sticky-note
 * colour (always with the course code); classes, shifts, protected time and events stay neutral,
 * each with its own icon, so they read apart without colour.
 */
import { COURSE_CLASSES, courseColor, courseIdForTask } from '../../lib/courseColor';
import type { Course, PlanBlock } from '../../types';
import type { IconName } from '../ui';
import type { WeekItem } from './weekModel';

export type CourseClasses = (typeof COURSE_CLASSES)[keyof typeof COURSE_CLASSES];

/** Icons for everything that isn't a course's study block. */
export const ITEM_ICON: Record<Exclude<WeekItem['kind'], 'block'>, IconName> = {
  class: 'users',
  shift: 'briefcase',
  protected: 'lock',
  event: 'calendar',
};

/** Icons for blocks that don't belong to a course. */
export const BLOCK_ICON: Record<PlanBlock['kind'], IconName> = {
  study: 'star',
  application: 'mail',
  buffer: 'refresh',
};

/** The course a block belongs to, with its colour classes. Null for applications and buffers. */
export function blockCourse(block: PlanBlock, courses: Course[]): { course: Course; cls: CourseClasses } | null {
  const id = courseIdForTask(block.taskId, courses);
  const course = id ? courses.find((c) => c.id === id) : undefined;
  return course ? { course, cls: COURSE_CLASSES[courseColor(course.id, courses)] } : null;
}

/** The course a class meeting belongs to (its item id is "class:<courseId>:<n>"). */
export function classCourse(item: WeekItem, courses: Course[]): { course: Course; cls: CourseClasses } | null {
  if (item.kind !== 'class') return null;
  const course = courses.find((c) => item.id.startsWith(`class:${c.id}:`));
  return course ? { course, cls: COURSE_CLASSES[courseColor(course.id, courses)] } : null;
}

/** Soft striped paper for protected time (inline style, so it needs no new CSS). */
export const PROTECTED_STRIPES = 'repeating-linear-gradient(135deg, rgb(95 103 121 / 0.09) 0 6px, transparent 6px 12px)';
