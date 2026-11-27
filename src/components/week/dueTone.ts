// How close a deadline is, as a colour with its word, for the week grid's due chips and markers.
import { DateTime } from 'luxon';
import { toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime } from '../../types';

export type DueTone = 'today' | 'tomorrow' | 'later' | 'past';

/** Today, tomorrow, later, or already past (relative to the student's today). */
export function dueTone(due: ISODateTime, today: ISODate, tz: string): DueTone {
  const days = Math.round(DateTime.fromISO(toLocalDate(due, tz)).diff(DateTime.fromISO(today), 'days').days);
  return days < 0 ? 'past' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'later';
}

/** Chip fill and text for each tone (theme `due-*` tokens). */
export const DUE_CHIP: Record<DueTone, string> = {
  today: 'bg-due-now text-due-now-ink',
  tomorrow: 'bg-due-next text-due-next-ink',
  later: 'bg-due-soon text-due-soon-ink border border-line',
  past: 'bg-paper-sunk text-ink-muted',
};

/** A solid dot for each tone (the day strip). */
export const DUE_DOT: Record<DueTone, string> = {
  today: 'bg-due-now',
  tomorrow: 'bg-due-next shadow-[inset_0_0_0_1px_var(--color-load-work-edge)]',
  later: 'bg-load-work-edge',
  past: 'bg-line-strong',
};

const ORDER: DueTone[] = ['today', 'tomorrow', 'later', 'past'];

/** The most urgent tone of a list of deadlines (null for none). */
export function nearestTone(dues: ISODateTime[], today: ISODate, tz: string): DueTone | null {
  const tones = dues.map((d) => dueTone(d, today, tz));
  return ORDER.find((t) => tones.includes(t)) ?? null;
}

/** Above this many deadlines, a day shows two chips and a "+n more" until opened. */
export const DUE_FOLD = 3;

/** Rows of chips above a day: all of up to three; otherwise two plus "+n more" (or all plus "Show fewer"). */
export function dueRows(count: number, all: boolean): number {
  if (count <= DUE_FOLD) return count;
  return all ? count + 1 : DUE_FOLD;
}
