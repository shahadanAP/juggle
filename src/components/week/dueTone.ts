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

/** A solid dot for each tone (the day strip). */
export const DUE_DOT: Record<DueTone, string> = {
  now: 'bg-due-now',
  today: 'bg-due-now',
  tomorrow: 'bg-due-next shadow-[inset_0_0_0_1px_var(--color-ink-muted)]',
  later: 'bg-ink-muted',
  past: 'bg-line-strong',
};

const ORDER: DueTone[] = ['now', 'today', 'tomorrow', 'later', 'past'];

/** The most urgent tone of a list of deadlines (null for none). */
export function nearestTone(dues: ISODateTime[], today: ISODate, tz: string): DueTone | null {
  const tones = dues.map((d) => dueTone(d, today, tz));
  return ORDER.find((t) => tones.includes(t)) ?? null;
}
