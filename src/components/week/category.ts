/**
 * The one colour code for what time goes to, shared by Home, Today and the week timetable.
 * Every use also prints the category's word (or icon), so colour is never the only signal.
 */
import type { IconName } from '../ui';
import type { GlyphName } from './Glyph';
import { isSitting } from './exams';
import type { Course } from '../../types';
import type { WeekItem } from './weekModel';

/** In a fixed order: it is also the stacking and legend order. */
export const CATEGORIES = ['class', 'study', 'work', 'apply', 'exam', 'event', 'personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CategoryStyle {
  label: string;
  icon: IconName;
  glyph: GlyphName;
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
  /** The same saturated hue as a grid card's left bar: legend swatches and breakdown bars next to the
   * week grid, so they match the cards exactly. */
  accent: string;
}

// Every style here reads the shared --color-load-* tokens (index.css), the one palette from the
// reference calendar design, so the calendar's cards and the rest of the app always match.
export const CATEGORY: Record<Category, CategoryStyle> = {
  class: { label: 'Class', icon: 'users', glyph: 'class', solid: 'bg-load-class', soft: 'bg-load-class-soft text-load-class-ink', stripe: 'border-l-load-class', line: 'bg-load-class', block: 'bg-load-class-soft text-load-class-ink border-load-class', accent: 'bg-load-class' },
  study: { label: 'Study', icon: 'star', glyph: 'study', solid: 'bg-load-study', soft: 'bg-load-study-soft text-load-study-ink', stripe: 'border-l-load-study', line: 'bg-load-study', block: 'bg-load-study-soft text-load-study-ink border-load-study', accent: 'bg-load-study' },
  work: {
    label: 'Work',
    icon: 'briefcase',
    glyph: 'work',
    solid: 'bg-load-work',
    soft: 'bg-load-work-soft text-load-work-ink',
    stripe: 'border-l-load-work-edge',
    line: 'bg-load-work-edge',
    block: 'bg-load-work-soft text-load-work-ink border-load-work',
    accent: 'bg-load-work',
  },
  apply: { label: 'Application', icon: 'mail', glyph: 'apply', solid: 'bg-load-apply', soft: 'bg-load-apply-soft text-load-apply-ink', stripe: 'border-l-load-apply', line: 'bg-load-apply', block: 'bg-load-apply-soft text-load-apply-ink border-load-apply', accent: 'bg-load-apply' },
  exam: { label: 'Exam', icon: 'flag', glyph: 'exam', solid: 'bg-load-exam', soft: 'bg-load-exam-soft text-load-exam-ink', stripe: 'border-l-load-exam', line: 'bg-load-exam', block: 'bg-load-exam-soft text-load-exam-ink border-load-exam', accent: 'bg-load-exam' },
  event: { label: 'Event', icon: 'calendar', glyph: 'event', solid: 'bg-load-event', soft: 'bg-load-event-soft text-load-event-ink', stripe: 'border-l-load-event', line: 'bg-load-event', block: 'bg-load-event-soft text-load-event-ink border-load-event', accent: 'bg-load-event' },
  personal: { label: 'Personal', icon: 'heart', glyph: 'protected', solid: 'bg-load-personal', soft: 'bg-paper-sunk text-ink-soft', stripe: 'border-l-load-personal', line: 'bg-load-personal', block: 'bg-paper-sunk text-ink-soft border-line-strong', accent: 'bg-line-strong' },
};

/** Each category's colour as a CSS value, for SVG charts that can't take a class. */
export const CATEGORY_HEX: Record<Category, string> = {
  class: 'var(--color-load-class)',
  study: 'var(--color-load-study)',
  work: 'var(--color-load-work)',
  apply: 'var(--color-load-apply)',
  exam: 'var(--color-load-exam)',
  event: 'var(--color-load-event)',
  personal: 'var(--color-line-strong)',
};

/** Deadlines that aren't exams (assignments, case reports, projects, quizzes): the reference's magenta. */
export const DUE_STYLE = { label: 'Due', block: 'bg-load-due-soft text-load-due-ink border-load-due', accent: 'bg-load-due', hex: 'var(--color-load-due)' };

/** Shifts without a confirmed roster remain visibly estimated on the timetable. */
export const ESTIMATED_BLOCK = 'bg-load-work-soft/70 text-load-work-ink border-load-work outline-[1.5px] -outline-offset-[3px] outline-dashed outline-load-work/70';

/** A faint hatch keeps protected time distinct from booked work. */
export const PROTECTED_HATCH = 'repeating-linear-gradient(135deg, rgb(58 55 96 / 0.08) 0 6px, transparent 6px 12px)';

/** Class colours, one per course in the order courses were added (written out so Tailwind finds them). */
export const CLASS_BLOCKS = [
  { block: 'bg-class-a-soft text-class-a-ink border-class-a', accent: 'bg-class-a', stripe: 'border-l-class-a' },
  { block: 'bg-class-b-soft text-class-b-ink border-class-b', accent: 'bg-class-b', stripe: 'border-l-class-b' },
  { block: 'bg-class-c-soft text-class-c-ink border-class-c', accent: 'bg-class-c', stripe: 'border-l-class-c' },
  { block: 'bg-class-d-soft text-class-d-ink border-class-d', accent: 'bg-class-d', stripe: 'border-l-class-d' },
  { block: 'bg-class-e-soft text-class-e-ink border-class-e', accent: 'bg-class-e', stripe: 'border-l-class-e' },
  { block: 'bg-class-f-soft text-class-f-ink border-class-f', accent: 'bg-class-f', stripe: 'border-l-class-f' },
] as const;

/** The course a class item belongs to: its id is `class:<courseId>:<n>`. */
export function classCourseId(item: WeekItem): string | null {
  if (item.kind !== 'class' || !item.id.startsWith('class:')) return null;
  const rest = item.id.slice('class:'.length);
  const at = rest.lastIndexOf(':');
  return at > 0 ? rest.slice(0, at) : null;
}

/**
 * How an item looks on the calendar: a class in its own course's colour (so two classes never look
 * alike), everything else in its kind's colour.
 */
export function itemLook(item: WeekItem, courses: Pick<Course, 'id'>[]): { block: string; accent: string; stripe: string } {
  const id = classCourseId(item);
  const i = id ? courses.findIndex((c) => c.id === id) : -1;
  if (i >= 0) return CLASS_BLOCKS[i % CLASS_BLOCKS.length];
  const c = CATEGORY[categoryOf(item)];
  return { block: c.block, accent: c.accent, stripe: c.stripe };
}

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
