/**
 * Each course keeps one friendly colour everywhere (radar items, week blocks, grades, imports).
 * Colours follow the order courses were added, so they stay stable as plans change.
 * Course colours label courses only; they never mean OK / Tight / Overloaded.
 */
import type { Course } from '../types';

export const COURSE_COLORS = ['sky', 'coral', 'lilac', 'teal', 'rose'] as const;
export type CourseColor = (typeof COURSE_COLORS)[number];

/** Tailwind classes for a course's chip, tile or left stripe. Written out in full so Tailwind finds them. */
export const COURSE_CLASSES: Record<CourseColor, { chip: string; text: string; fill: string; stripe: string }> = {
  sky: { chip: 'bg-course-sky text-course-sky-fg', text: 'text-course-sky-fg', fill: 'bg-course-sky', stripe: 'border-l-course-sky-fg' },
  coral: { chip: 'bg-course-coral text-course-coral-fg', text: 'text-course-coral-fg', fill: 'bg-course-coral', stripe: 'border-l-course-coral-fg' },
  lilac: { chip: 'bg-course-lilac text-course-lilac-fg', text: 'text-course-lilac-fg', fill: 'bg-course-lilac', stripe: 'border-l-course-lilac-fg' },
  teal: { chip: 'bg-course-teal text-course-teal-fg', text: 'text-course-teal-fg', fill: 'bg-course-teal', stripe: 'border-l-course-teal-fg' },
  rose: { chip: 'bg-course-rose text-course-rose-fg', text: 'text-course-rose-fg', fill: 'bg-course-rose', stripe: 'border-l-course-rose-fg' },
};

/** The colour for a course id, given the plan's courses. Unknown ids get the first colour. */
export function courseColor(courseId: string, courses: Pick<Course, 'id'>[]): CourseColor {
  const i = courses.findIndex((c) => c.id === courseId);
  return COURSE_COLORS[(i < 0 ? 0 : i) % COURSE_COLORS.length];
}

/** Finds the course a task or block belongs to from ids like "prep:<deliverableId>" or "upkeep:<courseId>:…". */
export function courseIdForTask(taskId: string, courses: Course[]): string | null {
  const id = taskId.replace(/^(carry:)+/, '');
  if (id.startsWith('upkeep:')) return id.split(':')[1] ?? null;
  if (id.startsWith('prep:')) {
    const d = id.slice(5).split('#')[0];
    return courses.find((c) => c.deliverables.some((x) => x.id === d))?.id ?? null;
  }
  return null;
}
