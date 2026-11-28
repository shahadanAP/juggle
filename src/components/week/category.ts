/**
 * The one colour code for what time goes to, shared by Home, Today and the week timetable.
 * Every use also prints the category's word (or icon), so colour is never the only signal.
 */
import type { IconName } from '../ui';
import { isSitting } from './exams';
import type { WeekItem } from './weekModel';

/** In a fixed order: it is also the stacking and legend order. */
export const CATEGORIES = ['class', 'study', 'work', 'apply', 'exam', 'event', 'personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CategoryStyle {
  label: string;
  icon: IconName;
  /** Solid fill (bars, stripes, dots). */
  solid: string;
  /** Soft fill with readable text (cards, tags, timetable blocks). */
  soft: string;
  /** Left stripe on a soft card. */
  stripe: string;
  /** Thin lines on white (work uses its darker edge). */
  line: string;
  /** A box on the week grid: its soft fill, text and left stripe, so boxes that follow each other read apart. */
  block: string;
}

export const CATEGORY: Record<Category, CategoryStyle> = {
  class: { label: 'Class', icon: 'users', solid: 'bg-load-class', soft: 'bg-load-class-soft text-load-class-ink', stripe: 'border-l-load-class', line: 'bg-load-class', block: 'bg-load-class-soft text-load-class-ink border-l-load-class' },
  study: { label: 'Study', icon: 'star', solid: 'bg-load-study', soft: 'bg-load-study-soft text-load-study-ink', stripe: 'border-l-load-study', line: 'bg-load-study', block: 'bg-load-study-soft text-load-study-ink border-l-load-study' },
  work: {
    label: 'Work',
    icon: 'briefcase',
    solid: 'bg-load-work',
    soft: 'bg-load-work-soft text-load-work-ink',
    stripe: 'border-l-load-work-edge',
    line: 'bg-load-work-edge',
    block: 'bg-load-work-soft text-load-work-ink border-l-load-work',
  },
  apply: { label: 'Application', icon: 'mail', solid: 'bg-load-apply', soft: 'bg-load-apply-soft text-load-apply-ink', stripe: 'border-l-load-apply', line: 'bg-load-apply', block: 'bg-load-apply-soft text-load-apply-ink border-l-load-apply' },
  exam: { label: 'Exam', icon: 'flag', solid: 'bg-load-exam', soft: 'bg-load-exam-soft text-load-exam-ink', stripe: 'border-l-load-exam', line: 'bg-load-exam', block: 'bg-load-exam-soft text-load-exam-ink border-l-load-exam' },
  event: { label: 'Event', icon: 'calendar', solid: 'bg-load-event', soft: 'bg-load-event-soft text-load-event-ink', stripe: 'border-l-load-event', line: 'bg-load-event', block: 'bg-load-event-soft text-load-event-ink border-l-load-event' },
  personal: { label: 'Personal', icon: 'heart', solid: 'bg-load-personal', soft: 'bg-paper-sunk text-ink-soft', stripe: 'border-l-load-personal', line: 'bg-load-personal', block: 'bg-paper-sunk text-ink-soft border-l-load-personal' },
};

/** What kind of time one item on the plan is. Study blocks for an application count as applications. */
export function categoryOf(item: WeekItem): Category {
  switch (item.kind) {
    case 'class':
      return 'class';
    case 'shift':
      return 'work';
    case 'event':
      return isSitting(item) ? 'exam' : 'event';
    case 'protected':
      return 'personal';
    case 'block':
      return item.block.kind === 'study' ? 'study' : 'apply';
  }
}

export interface PastStyle {
  /** Solid fill (ribbons, bars). */
  solid: string;
  /** Extra fade for the whole item ('' when the colour already says "past"). */
  fade: string;
}

/**
 * How time that has already ended looks on a day ribbon. Classes switch to their light blue (the dark
 * fill faded over white turns muddy); everything else keeps its colour at 60% opacity.
 */
export function pastStyle(category: Category): PastStyle {
  if (category === 'class') return { solid: 'bg-load-class-soft', fade: '' };
  return { solid: CATEGORY[category].solid, fade: 'opacity-60' };
}
