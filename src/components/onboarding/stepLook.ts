import { COURSE_CLASSES, COURSE_COLORS } from '../../lib/courseColor';
import type { IconName } from '../ui';

/** Each setup step has its own sticky-note colour and icon, used in the track and on the step heading. */
export const STEP_LOOK: { icon: IconName; color: (typeof COURSE_COLORS)[number] }[] = [
  { icon: 'star', color: 'sky' },
  { icon: 'upload', color: 'coral' },
  { icon: 'calendar', color: 'lilac' },
  { icon: 'heart', color: 'teal' },
  { icon: 'briefcase', color: 'rose' },
];

/** Solid segment colours for the track (the course ink colours, so they read on paper). */
const SEGMENT: Record<(typeof COURSE_COLORS)[number], string> = {
  sky: 'bg-course-sky-fg',
  coral: 'bg-course-coral-fg',
  lilac: 'bg-course-lilac-fg',
  teal: 'bg-course-teal-fg',
  rose: 'bg-course-rose-fg',
};

export function stepLook(i: number) {
  const look = STEP_LOOK[i % STEP_LOOK.length];
  return { ...look, classes: COURSE_CLASSES[look.color], segment: SEGMENT[look.color] };
}
