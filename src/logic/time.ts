// Calendar and clock helpers for the engine.
// Calendar dates are 'YYYY-MM-DD' strings in the student's zone. Date arithmetic is done in UTC so a
// clock change never shifts a day; real instants are only built through the student's zone.
import { DateTime, IANAZone } from 'luxon';
import type { ISODate, PlannerInput, Weekday } from '../types';

const DEFAULT_ZONE = 'America/Edmonton';
const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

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
