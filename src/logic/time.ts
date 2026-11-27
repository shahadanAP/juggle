// Calendar and clock helpers for the engine.
// Calendar dates are 'YYYY-MM-DD' strings in the student's zone. Date arithmetic is done in UTC so a
// clock change never shifts a day; real instants are only built through the student's zone.
import { DateTime, IANAZone } from 'luxon';
import type { HHMM, ISODate, ISODateTime, PlannerInput, Weekday, WeeklySlot } from '../types/index.js';

const DEFAULT_ZONE = 'America/Edmonton';
const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MS_PER_HOUR = 3_600_000;

export function zoneOf(input: PlannerInput): string {
  const zone = input.profile.timezone;
  return zone && IANAZone.isValidZone(zone) ? zone : DEFAULT_ZONE;
}

/** Rounds away floating-point noise so equal inputs give clean, comparable numbers. */
export function roundH(hours: number): number {
  return Math.round(hours * 1e6) / 1e6;
}

const asDate = (date: ISODate) => DateTime.fromISO(date, { zone: 'utc' });
const toDate = (dt: DateTime) => dt.toISODate() as ISODate;

export function addDays(date: ISODate, days: number): ISODate {
  return toDate(asDate(date).plus({ days }));
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round(asDate(b).diff(asDate(a), 'days').days);
}

export function mondayOf(date: ISODate): ISODate {
  return toDate(asDate(date).startOf('week'));
}

export function dayInWeek(weekStart: ISODate, day: Weekday): ISODate {
  return addDays(weekStart, DAYS.indexOf(day));
}

export function instantMs(iso: ISODateTime): number {
  return remember(`u|${iso}`, () => DateTime.fromISO(iso, { zone: 'utc' }).toMillis());
}

/**
 * Time-zone conversions are slow and repeat a lot, so their answers are remembered. The answers never
 * change for the same question, so results stay exactly the same.
 */
const remembered = new Map<string, number | string>();
function remember<T extends number | string>(key: string, work: () => T): T {
  const known = remembered.get(key);
  if (known !== undefined) return known as T;
  if (remembered.size > 100_000) remembered.clear();
  const value = work();
  remembered.set(key, value);
  return value;
}

/** The student's local calendar date at a UTC instant. */
export function localDateOf(iso: ISODateTime, zone: string): ISODate {
  return remember(`d|${iso}|${zone}`, () => toDate(DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone)));
}

/** The instant of a local wall-clock time on a date. A time skipped by a clock change moves forward. */
export function instantAt(date: ISODate, time: HHMM, zone: string): number {
  return remember(`i|${date}|${time}|${zone}`, () => DateTime.fromISO(`${date}T${time}`, { zone }).toMillis());
}

/** Minutes since local midnight. */
export function localMinuteOf(ms: number, zone: string): number {
  const at = DateTime.fromMillis(ms, { zone });
  return at.hour * 60 + at.minute;
}

/** UTC ISO string without milliseconds, e.g. '2026-10-21T18:00:00Z'. */
export function toIso(ms: number): ISODateTime {
  return DateTime.fromMillis(ms, { zone: 'utc' }).toISO({ suppressMilliseconds: true }) as ISODateTime;
}

/** A deadline in plain words, e.g. 'Oct 21, 6:00 PM'; a midnight deadline shows the date only. */
export function deadlineText(ms: number, zone: string): string {
  const at = DateTime.fromMillis(ms, { zone }).setLocale('en-US');
  return at.toFormat(at.hour === 0 && at.minute === 0 ? 'LLL d' : 'LLL d, h:mm a');
}

/** The same local time `days` calendar days later. */
export function plusDays(ms: number, days: number, zone: string): number {
  return DateTime.fromMillis(ms, { zone }).plus({ days }).toMillis();
}

/** Elapsed hours between two instants (a clock change counts as the real 23 or 25 hour day). */
export function elapsedHours(startMs: number, endMs: number): number {
  return Math.max(0, endMs - startMs) / MS_PER_HOUR;
}

/** Monday 00:00 to the next Monday 00:00 in the student's zone, as epoch milliseconds. */
export function weekBounds(weekStart: ISODate, zone: string): { startMs: number; endMs: number } {
  const start = DateTime.fromISO(weekStart, { zone }).startOf('day');
  return { startMs: start.toMillis(), endMs: start.plus({ weeks: 1 }).toMillis() };
}

/** Mondays from week 1 through the week containing `semesterEnd`. */
export function termWeeks(input: PlannerInput): ISODate[] {
  const weeks: ISODate[] = [];
  const last = mondayOf(input.semesterEnd);
  for (let w = mondayOf(input.semesterStart); w <= last; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/** 1 = the week containing `semesterStart`. */
export function weekNumberOf(input: PlannerInput, weekStart: ISODate): number {
  return Math.floor(daysBetween(mondayOf(input.semesterStart), weekStart) / 7) + 1;
}

export function isBreakWeek(input: PlannerInput, weekStart: ISODate): boolean {
  return input.breakWeeks.some((w) => mondayOf(w) === weekStart);
}

const minutesOf = (t: HHMM) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Wall-clock length of a `HH:MM` range; an end before the start runs past midnight. */
export function clockHours(start: HHMM, end: HHMM): number {
  return ((minutesOf(end) - minutesOf(start) + 1440) % 1440) / 60;
}

/** Biweekly slots run in weeks 1, 3, 5... */
export function occursInWeek(slot: WeeklySlot, weekNumber: number): boolean {
  return slot.recurrence !== 'biweekly' || Math.abs(weekNumber % 2) === 1;
}
