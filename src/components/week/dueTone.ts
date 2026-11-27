// How close a deadline is, as a colour with its word, for the week grid's due chips and markers.
import { DateTime } from 'luxon';
import { formatTime, toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime } from '../../types';

export type DueTone = 'now' | 'today' | 'tomorrow' | 'later' | 'past';

const SOON_MS = 3 * 3_600_000;

/**
 * Now (within 3 hours), today, tomorrow, later, or already past, relative to the student's today.
 * Without `now`, a deadline later today is just "today".
 */
export function dueTone(due: ISODateTime, today: ISODate, tz: string, now?: ISODateTime): DueTone {
  const days = Math.round(DateTime.fromISO(toLocalDate(due, tz)).diff(DateTime.fromISO(today), 'days').days);
  if (days < 0) return 'past';
  if (days > 0) return days === 1 ? 'tomorrow' : 'later';
  if (!now) return 'today';
  const left = Date.parse(due) - Date.parse(now);
  return left < 0 ? 'past' : left <= SOON_MS ? 'now' : 'today';
}

/** A deadline's time for a chip: "1 pm"; end-of-day deadlines read "Tonight" today and nothing otherwise. */
export function dueTimeLabel(due: ISODateTime, today: ISODate, tz: string): string {
  const at = DateTime.fromISO(due, { zone: tz });
  if (at.hour === 23 && at.minute >= 59) return toLocalDate(due, tz) === today ? 'Tonight' : '';
  return formatTime(due, tz);
}

/** Chip fill and text for each tone (theme `due-*` tokens). */
export const DUE_CHIP: Record<DueTone, string> = {
  now: 'bg-due-now text-due-now-ink',
  today: 'bg-over-bg text-over border border-over-line',
  tomorrow: 'bg-due-next text-due-next-ink',
  later: 'bg-due-soon text-due-soon-ink border border-line',
  past: 'bg-paper-sunk text-ink-muted',
};

/** A solid dot for each tone (the day strip). */
export const DUE_DOT: Record<DueTone, string> = {
  now: 'bg-due-now',
  today: 'bg-due-now',
  tomorrow: 'bg-due-next shadow-[inset_0_0_0_1px_var(--color-load-work-edge)]',
  later: 'bg-load-work-edge',
  past: 'bg-line-strong',
};

const ORDER: DueTone[] = ['now', 'today', 'tomorrow', 'later', 'past'];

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
