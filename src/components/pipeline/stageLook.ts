/**
 * Each pipeline stage keeps one colour and icon on the board (column header, count bubble, phone tab).
 * The stage name is always written next to it, so colour is never the only signal.
 */
import { COURSE_CLASSES, COURSE_COLORS } from '../../lib/courseColor';
import type { PipelineStage } from '../../types';
import type { IconName } from '../ui';

export interface StageLook {
  icon: IconName;
  /** Soft fill + readable ink for the column header strip and the selected phone tab. */
  strip: string;
  /** The icon tile and count bubble inside the strip. */
  tile: string;
  /** Border for the selected phone tab. */
  border: string;
}

export const STAGE_LOOK: Record<PipelineStage, StageLook> = {
  researching: { icon: 'star', strip: 'bg-course-sky text-course-sky-fg', tile: 'bg-course-sky-fg text-white', border: 'border-course-sky-fg' },
  applied: { icon: 'mail', strip: 'bg-course-lilac text-course-lilac-fg', tile: 'bg-course-lilac-fg text-white', border: 'border-course-lilac-fg' },
  interview: { icon: 'mic', strip: 'bg-course-coral text-course-coral-fg', tile: 'bg-course-coral-fg text-white', border: 'border-course-coral-fg' },
  offer: { icon: 'check-circle', strip: 'bg-ok-bg text-ok', tile: 'bg-ok text-white', border: 'border-ok' },
  rejected: { icon: 'x', strip: 'bg-paper-sunk text-ink-soft', tile: 'bg-ink-muted text-white', border: 'border-ink-muted' },
};

/** A friendly, stable colour for a company's initial avatar (same name, same colour). */
export function companyChip(company: string): string {
  // FNV-1a: spreads similar names across the colours (a plain *31 hash is just the letter sum mod 5).
  let h = 2166136261;
  for (const ch of company.trim().toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return COURSE_CLASSES[COURSE_COLORS[h % COURSE_COLORS.length]].chip;
}

/** The first letter of the company, or a dot when there isn't one yet. */
export function companyInitial(company: string): string {
  const first = Array.from(company.trim())[0];
  return first ? first.toLocaleUpperCase() : '·';
}
