/**
 * Pure helpers for the Month and Year views: which weeks/days to show, and what's on each day,
 * reusing weekModel's own itemsForWeek/itemsByDay rather than re-deriving items per day.
 */
import { DateTime } from 'luxon';
import { weekStartOf } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { categoryOf, type Category } from './category';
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
  categories: Category[];
}

/** Every day shown on a month grid (always full weeks, so some days spill into neighbouring months). */
export function monthDays(input: PlannerInput, schedule: ScheduleResult | null, monthStart: ISODate, tz: string): MonthDay[] {
  const gridStart = monthGridStart(monthStart, tz);
  const monthNum = DateTime.fromISO(monthStart, { zone: tz }).month;
  const weeks: ISODate[] = [];
  let cur = DateTime.fromISO(gridStart, { zone: tz });
  // 6 weeks always covers a month's worth of calendar rows.
  for (let i = 0; i < 6; i++) {
    weeks.push(cur.toISODate() ?? gridStart);
    cur = cur.plus({ weeks: 1 });
  }
  const out: MonthDay[] = [];
  for (const weekStart of weeks) {
    const byDay = itemsByDay(itemsForWeek(input, schedule, weekStart), weekStart, tz);
    for (const d of byDay) {
      const inMonth = DateTime.fromISO(d.date, { zone: tz }).month === monthNum;
      const categories = Array.from(new Set(d.items.map(categoryOf)));
      out.push({ date: d.date, inMonth, items: d.items, categories });
      if (out.length >= 42) break;
    }
    if (out.length >= 42) break;
  }
  return out;
}

/** A rough 0-1 load reading for one day: hours of class/work/study/apply time against a 12h ceiling. */
export function dayLoad(items: WeekItem[]): number {
  const hours = items.reduce((sum, item) => {
    const diff = DateTime.fromISO(item.end).diff(DateTime.fromISO(item.start), 'hours').hours;
    return sum + Math.max(diff, 0);
  }, 0);
  return Math.min(hours / 12, 1);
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

/** The first of January (or the semester's first month) through December for one calendar year. */
export function yearMonths(input: PlannerInput, year: number): ISODate[] {
  return semesterMonths(input).filter((m) => DateTime.fromISO(m).year === year);
}

/** Every calendar year the semester touches. */
export function semesterYears(input: PlannerInput): number[] {
  const months = semesterMonths(input);
  return Array.from(new Set(months.map((m) => DateTime.fromISO(m).year))).sort((a, b) => a - b);
}
