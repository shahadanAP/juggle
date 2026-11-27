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

export interface ItemLabel {
  /** The course code, shown as a small label before or above the title ("FNCE 341"). */
  code?: string;
  /** The short title, without the code ("Midterm prep", "Corporate Finance", "Cafe"). */
  title: string;
}

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A title without a leading course code: "FNCE 341 midterm prep" → "Midterm prep". */
export function withoutCode(title: string, code: string): string {
  const t = title.trim();
  if (!code || !t.toLowerCase().startsWith(code.toLowerCase())) return t;
  const rest = t.slice(code.length).replace(/^[\s:·–-]+/, '');
  return rest ? capitalize(rest) : t;
}

/**
 * One naming rule for every screen: a small course code label plus a short title. Classes are
 * titled by the course name, study blocks by what the work is; anything else titled with a course
 * code is split the same way. Shifts, protected time and applications keep their own title.
 */
export function itemLabel(item: WeekItem, courses: Course[]): ItemLabel {
  if (item.kind === 'class') {
    const course = classCourse(item, courses)?.course;
    return { code: course?.code ?? item.title, title: course?.name || item.detail || item.title };
  }
  // A block's own course, else any course whose code starts the title (carried-over work, exam sittings).
  const course =
    (item.kind === 'block' ? blockCourse(item.block, courses)?.course : undefined) ??
    courses.find((c) => c.code && item.title.toLowerCase().startsWith(c.code.toLowerCase()));
  if (course) return { code: course.code, title: withoutCode(item.title, course.code) };
  return { title: item.title };
}
