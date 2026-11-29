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
  /** A box on the week grid: a bolder, fuller colour than `.soft` -- a whole-card wash in the
   * category's own hue plus a matching full border, the look a calendar app's own event chips use,
   * rather than a pale tint with a thin accent. Still readable text, never colour-only. */
  block: string;
}

// `.block`'s fill/border below are sampled directly from the reference calendar screenshot (its own
// pastel family is a bit more saturated than this app's shared --color-load-*-soft tokens), kept as
// arbitrary values scoped to just the week grid card rather than edited into index.css -- that file
// is Shahadan's, and its soft tokens are already colour-blind-checked for their own, wider use.
export const CATEGORY: Record<Category, CategoryStyle> = {
  class: { label: 'Class', icon: 'users', solid: 'bg-load-class', soft: 'bg-load-class-soft text-load-class-ink', stripe: 'border-l-load-class', line: 'bg-load-class', block: 'bg-[#c9defc] text-[#1a5fd0] border-[#1a5fd0]' },
  study: { label: 'Study', icon: 'star', solid: 'bg-load-study', soft: 'bg-load-study-soft text-load-study-ink', stripe: 'border-l-load-study', line: 'bg-load-study', block: 'bg-[#e1cdef] text-[#7b2cbf] border-[#7b2cbf]' },
  work: {
    label: 'Work',
    icon: 'briefcase',
    solid: 'bg-load-work',
    soft: 'bg-load-work-soft text-load-work-ink',
    stripe: 'border-l-load-work-edge',
    line: 'bg-load-work-edge',
    block: 'bg-[#feeccf] text-[#d97f06] border-[#f0960e]',
  },
  apply: { label: 'Application', icon: 'mail', solid: 'bg-load-apply', soft: 'bg-load-apply-soft text-load-apply-ink', stripe: 'border-l-load-apply', line: 'bg-load-apply', block: 'bg-[#cdf2dc] text-[#15964a] border-[#15a34a]' },
  exam: { label: 'Exam', icon: 'flag', solid: 'bg-load-exam', soft: 'bg-load-exam-soft text-load-exam-ink', stripe: 'border-l-load-exam', line: 'bg-load-exam', block: 'bg-[#fdc9dc] text-[#d6195a] border-[#d6195a]' },
  event: { label: 'Event', icon: 'calendar', solid: 'bg-load-event', soft: 'bg-load-event-soft text-load-event-ink', stripe: 'border-l-load-event', line: 'bg-load-event', block: 'bg-[#d6f3fb] text-[#0b93ad] border-[#0ea5c0]' },
  personal: { label: 'Personal', icon: 'heart', solid: 'bg-load-personal', soft: 'bg-paper-sunk text-ink-soft', stripe: 'border-l-load-personal', line: 'bg-load-personal', block: 'bg-paper-sunk text-ink-soft border-line-strong' },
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
