/**
 * The one colour code for what time goes to, shared by Home, Today and the week timetable.
 * Every use also prints the category's word (or icon), so colour is never the only signal.
 */
import type { IconName } from '../ui';
import type { GlyphName } from './Glyph';
import { isSitting } from './exams';
import type { WeekItem } from './weekModel';

/** In a fixed order: it is also the stacking and legend order. */
export const CATEGORIES = ['class', 'study', 'work', 'apply', 'exam', 'event', 'personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CategoryStyle {
  label: string;
  icon: IconName;
  /** Juggle's own drawn symbol for this kind (see Glyph.tsx). */
  glyph: GlyphName;
  /** Solid fill (bars, stripes, dots). */
  solid: string;
  /** Soft fill with readable text (cards, tags). */
  soft: string;
  /** Left stripe on a soft card. */
  stripe: string;
  /** Thin lines on white (work uses its darker edge). */
  line: string;
  /** A box on the week grid: the bold solid fill with its own readable text. */
  block: string;
}

export const CATEGORY: Record<Category, CategoryStyle> = {
  class: { label: 'Class', icon: 'users', glyph: 'class', solid: 'bg-load-class', soft: 'bg-load-class-soft text-load-class-ink', stripe: 'border-l-load-class', line: 'bg-load-class', block: 'bg-load-class text-load-class-on' },
  study: { label: 'Study', icon: 'star', glyph: 'study', solid: 'bg-load-study', soft: 'bg-load-study-soft text-load-study-ink', stripe: 'border-l-load-study', line: 'bg-load-study', block: 'bg-load-study text-load-study-on' },
  work: {
    label: 'Work',
    icon: 'briefcase',
    glyph: 'work',
    solid: 'bg-load-work',
    soft: 'bg-load-work-soft text-load-work-ink',
    stripe: 'border-l-load-work-edge',
    line: 'bg-load-work-edge',
    block: 'bg-load-work text-load-work-on',
  },
  apply: { label: 'Application', icon: 'mail', glyph: 'apply', solid: 'bg-load-apply', soft: 'bg-load-apply-soft text-load-apply-ink', stripe: 'border-l-load-apply', line: 'bg-load-apply', block: 'bg-load-apply text-load-apply-on' },
  exam: { label: 'Exam', icon: 'flag', glyph: 'exam', solid: 'bg-load-exam', soft: 'bg-load-exam-soft text-load-exam-ink', stripe: 'border-l-load-exam', line: 'bg-load-exam', block: 'bg-load-exam text-load-exam-on' },
  event: { label: 'Event', icon: 'calendar', glyph: 'event', solid: 'bg-load-event', soft: 'bg-load-event-soft text-load-event-ink', stripe: 'border-l-load-event', line: 'bg-load-event', block: 'bg-load-event text-load-event-on' },
  personal: { label: 'Personal', icon: 'heart', glyph: 'protected', solid: 'bg-load-personal', soft: 'bg-paper-sunk text-ink-soft', stripe: 'border-l-load-personal', line: 'bg-load-personal', block: 'bg-load-protected text-load-protected-ink' },
};

/**
 * Shifts that are only estimates (no roster yet): the work colour as a light hatch with a dashed
 * edge, so a real shift reads as solid and a guessed one doesn't.
 */
export const ESTIMATED_BLOCK = 'bg-load-work-soft text-load-work-ink outline-2 -outline-offset-2 outline-dashed outline-load-work';
export const ESTIMATED_HATCH = 'repeating-linear-gradient(135deg, rgb(194 65 12 / 0.16) 0 5px, transparent 5px 11px)';

/** Protected time: a faint hatch over its lilac, so it reads as kept, not booked. */
export const PROTECTED_HATCH = 'repeating-linear-gradient(135deg, rgb(58 55 96 / 0.08) 0 6px, transparent 6px 12px)';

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
