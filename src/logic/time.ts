// Calendar and clock helpers for the engine.
// Calendar dates are 'YYYY-MM-DD' strings in the student's zone. Date arithmetic is done in UTC so a
// clock change never shifts a day; real instants are only built through the student's zone.
import { DateTime, IANAZone } from 'luxon';
import type { HHMM, ISODate, ISODateTime, PlannerInput, Weekday, WeeklySlot } from '../types/index.js';

const DEFAULT_ZONE = 'America/Edmonton';
const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MS_PER_HOUR = 3_600_000;

const validZones = new Map<string, boolean>();

export function zoneOf(input: PlannerInput): string {
  const zone = input.profile.timezone;
  if (!zone) return DEFAULT_ZONE;
  // Checking a zone name builds a date formatter, which is slow; the answer never changes for a name.
  let valid = validZones.get(zone);
  if (valid === undefined) {
    valid = IANAZone.isValidZone(zone);
    validZones.set(zone, valid);
  }
  return valid ? zone : DEFAULT_ZONE;
}

/** Rounds away floating-point noise so equal inputs give clean, comparable numbers. */
export function roundH(hours: number): number {
  return Math.round(hours * 1e6) / 1e6;
}

const asDate = (date: ISODate) => DateTime.fromISO(date, { zone: 'utc' });
const toDate = (dt: DateTime) => dt.toISODate() as ISODate;

const DAY_MS = 86_400_000;
/** Remembered answers kept per table before it starts again (it never changes an answer). */
const LIMIT = 100_000;
const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FIRST_MS = Date.UTC(1000, 0, 1);
const PAST_MS = Date.UTC(10000, 0, 1);

/**
 * Midnight UTC of a plain, real 'YYYY-MM-DD' date (years 1000 to 9999), or null for anything else.
 * Plain dates are worked out with integer maths; anything else still goes through luxon, so every
 * answer is the same as luxon's.
 */
function plainDateMs(date: ISODate): number | null {
  const m = PLAIN_DATE.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (y < 1000) return null;
  const ms = Date.UTC(y, mo, d);
  const back = new Date(ms);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo && back.getUTCDate() === d ? ms : null;
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** 'YYYY-MM-DD' of a UTC midnight, or null when its year is outside 1000 to 9999. */
function plainDateOf(ms: number): ISODate | null {
  if (!(ms >= FIRST_MS && ms < PAST_MS)) return null;
  const at = new Date(ms);
  return `${at.getUTCFullYear()}-${pad2(at.getUTCMonth() + 1)}-${pad2(at.getUTCDate())}`;
}

const shifted = new Map<string, Map<number, ISODate>>();
export function addDays(date: ISODate, days: number): ISODate {
  let byDays = shifted.get(date);
  const known = byDays?.get(days);
  if (known !== undefined) return known;
  const ms = Number.isInteger(days) ? plainDateMs(date) : null;
  const fast = ms === null ? null : plainDateOf(ms + days * DAY_MS);
  const result = fast ?? toDate(asDate(date).plus({ days }));
  if (!byDays || byDays.size > 1000) {
    if (shifted.size > LIMIT) shifted.clear();
    byDays = new Map();
    shifted.set(date, byDays);
  }
  byDays.set(days, result);
  return result;
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const aMs = plainDateMs(a);
  const bMs = aMs === null ? null : plainDateMs(b);
  if (aMs !== null && bMs !== null) return (bMs - aMs) / DAY_MS;
  return Math.round(asDate(b).diff(asDate(a), 'days').days);
}

const mondays = new Map<string, ISODate>();
export function mondayOf(date: ISODate): ISODate {
  let monday = mondays.get(date);
  if (monday === undefined) {
    const ms = plainDateMs(date);
    const fast = ms === null ? null : plainDateOf(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
    monday = fast ?? toDate(asDate(date).startOf('week'));
    if (mondays.size > 100_000) mondays.clear();
    mondays.set(date, monday);
  }
  return monday;
}

export function dayInWeek(weekStart: ISODate, day: Weekday): ISODate {
  return addDays(weekStart, DAYS.indexOf(day));
}

/**
 * Time-zone conversions are slow and repeat a lot, so their answers are remembered, one table per
 * question. The answers never change for the same question, so results stay exactly the same.
 */
type Memo<T> = Map<string, T>;
function remember<T extends number | string>(memo: Memo<T>, key: string, work: () => T): T {
  const known = memo.get(key);
  if (known !== undefined) return known;
  if (memo.size > LIMIT) memo.clear();
  const value = work();
  memo.set(key, value);
  return value;
}
/** One table per zone, so a key is just the question's own text. */
function zoneMemo<T>(byZone: Map<string, Memo<T>>, zone: string): Memo<T> {
  let memo = byZone.get(zone);
  if (!memo) {
    memo = new Map();
    byZone.set(zone, memo);
  }
  return memo;
}

const instants: Memo<number> = new Map();
export function instantMs(iso: ISODateTime): number {
  return remember(instants, iso, () => DateTime.fromISO(iso, { zone: 'utc' }).toMillis());
}

const localDates = new Map<string, Memo<ISODate>>();
/** The student's local calendar date at a UTC instant. */
export function localDateOf(iso: ISODateTime, zone: string): ISODate {
  return remember(zoneMemo(localDates, zone), iso, () => toDate(DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone)));
}

const wallInstants = new Map<string, Memo<number>>();
/** The instant of a local wall-clock time on a date. A time skipped by a clock change moves forward. */
export function instantAt(date: ISODate, time: HHMM, zone: string): number {
  const iso = `${date}T${time}`;
  return remember(zoneMemo(wallInstants, zone), iso, () => DateTime.fromISO(iso, { zone }).toMillis());
}

/** Minutes since local midnight. */
const localMinutes = new Map<string, Map<number, number>>();
export function localMinuteOf(ms: number, zone: string): number {
  let memo = localMinutes.get(zone);
  if (!memo) localMinutes.set(zone, (memo = new Map()));
  let minute = memo.get(ms);
  if (minute === undefined) {
    const at = DateTime.fromMillis(ms, { zone });
    minute = at.hour * 60 + at.minute;
    if (memo.size > LIMIT) memo.clear();
    memo.set(ms, minute);
  }
  return minute;
}

/** UTC ISO string without milliseconds, e.g. '2026-10-21T18:00:00Z'. */
const isoTexts = new Map<number, ISODateTime>();
export function toIso(ms: number): ISODateTime {
  // Years 1000 to 9999 read the same from the built-in formatter; anything else goes through luxon.
  if (!(ms >= FIRST_MS && ms < PAST_MS && Number.isInteger(ms))) {
    return DateTime.fromMillis(ms, { zone: 'utc' }).toISO({ suppressMilliseconds: true }) as ISODateTime;
  }
  let text = isoTexts.get(ms);
  if (text === undefined) {
    const full = new Date(ms).toISOString();
    text = ms % 1000 === 0 ? `${full.slice(0, 19)}Z` : full;
    if (isoTexts.size > LIMIT) isoTexts.clear();
    isoTexts.set(ms, text);
  }
  return text;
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
const weekStarts = new Map<string, Memo<number>>();
const weekEnds = new Map<string, Memo<number>>();
export function weekBounds(weekStart: ISODate, zone: string): { startMs: number; endMs: number } {
  const start = () => DateTime.fromISO(weekStart, { zone }).startOf('day');
  return {
    startMs: remember(zoneMemo(weekStarts, zone), weekStart, () => start().toMillis()),
    endMs: remember(zoneMemo(weekEnds, zone), weekStart, () => start().plus({ weeks: 1 }).toMillis()),
  };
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
export function occursInWeek(slot: WeeklySlot, weekNumber: number, monday?: ISODate): boolean {
  if (slot.recurrence === 'biweekly' && Math.abs(weekNumber % 2) !== 1) return false;
  // A slot limited to some dates (a block-week course) meets only when its day falls inside them.
  if ((slot.from || slot.until) && monday) {
    const date = dayInWeek(monday, slot.day);
    if ((slot.from && date < slot.from) || (slot.until && date > slot.until)) return false;
  }
  return true;
}
