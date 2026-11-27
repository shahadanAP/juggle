/**
 * The one colour code for what time goes to, shared by Home, Today and the week timetable.
 * Every use also prints the category's word (or icon), so colour is never the only signal.
 */
import type { IconName } from '../ui';
import type { WeekItem } from './weekModel';

/** In a fixed order: it is also the stacking and legend order. */
export const CATEGORIES = ['class', 'study', 'work', 'apply', 'event', 'personal'] as const;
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
  /** Thin lines on white (yellow uses its darker edge). */
  line: string;
  /** A box on the week grid: fill, text and left stripe. Classes are filled, so they read apart from study. */
  block: string;
}

export const CATEGORY: Record<Category, CategoryStyle> = {
  class: { label: 'Class', icon: 'users', solid: 'bg-load-class', soft: 'bg-brand-100 text-brand-950', stripe: 'border-l-load-class', line: 'bg-load-class', block: 'bg-load-class text-white border-l-brand-950' },
  study: { label: 'Study', icon: 'star', solid: 'bg-load-study', soft: 'bg-brand-50 text-brand-900', stripe: 'border-l-load-study', line: 'bg-load-study', block: 'bg-brand-50 text-brand-900 border border-brand-200 border-l-load-study' },
  work: {
    label: 'Work',
    icon: 'briefcase',
    solid: 'bg-load-work shadow-[inset_0_0_0_1.5px_var(--color-load-work-edge)]',
    soft: 'bg-highlight-soft text-ink',
    stripe: 'border-l-load-work-edge',
    line: 'bg-load-work-edge',
    block: 'bg-highlight-soft/70 text-ink border-l-load-work-edge',
  },
  apply: { label: 'Application', icon: 'mail', solid: 'bg-load-apply', soft: 'bg-load-apply-soft text-load-apply-ink', stripe: 'border-l-load-apply', line: 'bg-load-apply', block: 'bg-load-apply-soft text-load-apply-ink border-l-load-apply' },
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
      return 'event';
    case 'protected':
      return 'personal';
    case 'block':
      return item.block.kind === 'study' ? 'study' : 'apply';
  }
}
