import type { LoadStatus } from '../types';

/** The word shown next to each load colour. Colour is never the only signal. */
export const STATUS_WORD: Record<LoadStatus, string> = {
  green: 'On track',
  amber: 'Tight',
  red: 'Overloaded',
};

/** One-line plain explanation of each status, for tooltips and screen readers. */
export const STATUS_DESCRIPTION: Record<LoadStatus, string> = {
  green: 'Work fits in your free time with room to spare.',
  amber: 'Work just about fits in your free time.',
  red: 'More work than free time this week.',
};

export function statusWord(status: LoadStatus): string {
  return STATUS_WORD[status];
}
