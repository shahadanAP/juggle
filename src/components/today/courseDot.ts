import type { CourseColor } from '../../lib/courseColor';

/** A course's colour as a small dot (written out in full so Tailwind finds the classes). */
export const DOT: Record<CourseColor, string> = {
  sky: 'bg-course-sky-fg',
  coral: 'bg-course-coral-fg',
  lilac: 'bg-course-lilac-fg',
  teal: 'bg-course-teal-fg',
  rose: 'bg-course-rose-fg',
};
