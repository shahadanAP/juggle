/**
 * Pure helpers for the Month and Year views: which weeks/days to show, and what's on each day,
 * reusing weekModel's own itemsForWeek/itemsByDay rather than re-deriving items per day.
 */
import { DateTime } from 'luxon';
import { weekStartOf } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { dueOn, type DueItem } from '../today/todayModel';
import { busyHours } from './gridModel';
import { itemsByDay, itemsForWeek, type WeekItem } from './weekModel';

/** The Monday that starts the calendar grid for the month containing `monthStart` (a day in that month). */
export function monthGridStart(monthStart: ISODate, tz: string): ISODate {
  const first = DateTime.fromISO(monthStart, { zone: tz }).startOf('month');
  return weekStartOf(first.toISODate() ?? monthStart, tz);
}

/** The first of every month touched by the semester, in order. */
export function semesterMonths(input: PlannerInput): ISODate[] {
  const start = DateTime.fromISO(input.semesterStart).startOf('month');
  const end = DateTime.fromISO(input.semesterEnd).startOf('month');
  const out: ISODate[] = [];
  let cur = start;
  while (cur <= end && out.length < 24) {
    out.push(cur.toISODate() ?? '');
    cur = cur.plus({ months: 1 });
  }
  return out;
}

export interface MonthDay {
  date: ISODate;
  inMonth: boolean;
  items: WeekItem[];
  /** Hours booked: classes, shifts, study, applications, events (protected time isn't work). */
  busy: number;
  /** Deadlines and applications due that day. */
  due: DueItem[];
}

/**
 * Every day on a month grid, Monday first, in whole weeks: only as many weeks as the month needs
 * (four to six), so a short month isn't padded out with a row of the next one.
 */
export function monthDays(input: PlannerInput, schedule: ScheduleResult | null, monthStart: ISODate, tz: string): MonthDay[] {
  const month = DateTime.fromISO(monthStart, { zone: tz }).startOf('month');
  const last = month.endOf('month').toISODate() as ISODate;
  const out: MonthDay[] = [];
  let week = DateTime.fromISO(monthGridStart(monthStart, tz), { zone: tz });
  while ((week.toISODate() as ISODate) <= last) {
    const weekStart = week.toISODate() as ISODate;
    for (const d of itemsByDay(itemsForWeek(input, schedule, weekStart), weekStart, tz)) {
      out.push({
        date: d.date,
        inMonth: DateTime.fromISO(d.date, { zone: tz }).month === month.month,
        items: d.items,
        busy: busyHours(d.items),
        due: dueOn(input, d.date),
      });
    }
    week = week.plus({ weeks: 1 });
  }
  return out;
}

/** How full a day is, 0 (free) to 4 (8 h or more booked), for a one-colour heat scale. */
export function busyLevel(hours: number): 0 | 1 | 2 | 3 | 4 {
  if (hours <= 0) return 0;
  if (hours < 2) return 1;
  if (hours < 5) return 2;
  if (hours < 8) return 3;
  return 4;
}

export interface MonthSummary {
  /** Hours booked across the month's own days. */
  busy: number;
  due: number;
  /** The month's fullest day, or null when nothing is booked. */
  peak: { date: ISODate; busy: number } | null;
}

/** Totals for one month's own days (not the spill-over days from the weeks either side). */
export function monthSummary(days: MonthDay[]): MonthSummary {
  const own = days.filter((d) => d.inMonth);
  const peak = own.reduce<MonthDay | null>((best, d) => (d.busy > 0 && (!best || d.busy > best.busy) ? d : best), null);
  return {
    busy: own.reduce((sum, d) => sum + d.busy, 0),
    due: own.reduce((sum, d) => sum + d.due.length, 0),
    peak: peak ? { date: peak.date, busy: peak.busy } : null,
  };
}

/** Clamp a month's first-of-month to the semester's own month range, same idea as defaultWeek. */
export function defaultMonth(input: PlannerInput, today: ISODate, tz: string): ISODate {
  const months = semesterMonths(input);
  const current = DateTime.fromISO(today, { zone: tz }).startOf('month').toISODate() ?? today;
  if (months.length === 0) return current;
  if (current < months[0]) return months[0];
  if (current > months[months.length - 1]) return months[months.length - 1];
  return current;
}

/** The first of every semester month in one calendar year. */
export function yearMonths(input: PlannerInput, year: number): ISODate[] {
  return semesterMonths(input).filter((m) => DateTime.fromISO(m).year === year);
}

/** Every calendar year the semester touches. */
export function semesterYears(input: PlannerInput): number[] {
  const months = semesterMonths(input);
  return Array.from(new Set(months.map((m) => DateTime.fromISO(m).year))).sort((a, b) => a - b);
}
