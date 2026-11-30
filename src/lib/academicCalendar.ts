/**
 * Official University of Calgary term dates Juggle can fill in, so a student never types reading week
 * or Thanksgiving. Source: Office of the Registrar, ucalgary.ca/registrar/dates (checked Nov 28, 2026).
 * Update these each year; nothing else in the app hard-codes term dates.
 */
import { DateTime } from 'luxon';
import type { ISODate, NoClassDay } from '../types';

export interface OfficialTerm {
  label: string;               // 'Fall 2026'
  /** Monday of the first week of classes (the plan starts here). */
  start: ISODate;
  /** Last day of final exams (the plan ends here). */
  end: ISODate;
  firstClass: ISODate;
  lastClass: ISODate;
  /** Mondays of term-break weeks (no classes). */
  breakWeeks: ISODate[];
  /** University closures on class days (outside break weeks). */
  closures: NoClassDay[];
  exams: { start: ISODate; end: ISODate };
  /** Block Week: five days of intensive courses just before the term's classes start. */
  blockWeek?: { start: ISODate; end: ISODate };
}

export const SOURCE_URL = 'https://www.ucalgary.ca/registrar/dates';

export const UCALGARY_TERMS: OfficialTerm[] = [
  {
    label: 'Fall 2026',
    start: '2026-08-31',
    end: '2026-12-18',
    firstClass: '2026-09-01',
    lastClass: '2026-12-04',
    breakWeeks: ['2026-11-09'], // Term break Nov 8–14 (Remembrance Day, Nov 11, falls inside it)
    closures: [
      { date: '2026-09-07', label: 'Labour Day' },
      { date: '2026-09-30', label: 'National Day for Truth and Reconciliation' },
      { date: '2026-10-12', label: 'Thanksgiving Day' },
    ],
    exams: { start: '2026-12-08', end: '2026-12-18' },
    blockWeek: { start: '2026-08-24', end: '2026-08-28' },
  },
  {
    label: 'Winter 2027',
    start: '2027-01-11',
    end: '2027-04-27',
    firstClass: '2027-01-11',
    lastClass: '2027-04-13',
    breakWeeks: ['2027-02-15'], // Term break Feb 14–20 (Family Day, Feb 15, falls inside it)
    closures: [
      { date: '2027-03-26', label: 'Good Friday' },
      { date: '2027-03-29', label: 'Easter Monday' },
    ],
    exams: { start: '2027-04-16', end: '2027-04-27' },
    blockWeek: { start: '2027-01-04', end: '2027-01-08' },
  },
];

function weekdaysBetween(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = DateTime.fromISO(from); d <= DateTime.fromISO(to); d = d.plus({ days: 1 })) {
    if (d.weekday <= 5) out.push(d.toISODate() ?? '');
  }
  return out;
}

/**
 * Every weekday in the plan with no classes: closures, days before the first class, and the days
 * after the last class (exam period). Break weeks are separate (`breakWeeks`).
 */
export function noClassDaysOf(term: OfficialTerm): NoClassDay[] {
  const before = weekdaysBetween(term.start, DateTime.fromISO(term.firstClass).minus({ days: 1 }).toISODate() ?? '').map((date) => ({ date, label: 'Before classes start' }));
  const after = weekdaysBetween(DateTime.fromISO(term.lastClass).plus({ days: 1 }).toISODate() ?? '', term.end).map((date) => ({
    date,
    label: date >= term.exams.start ? 'Final exams' : 'No classes before final exams',
  }));
  return [...before, ...term.closures, ...after].sort((a, b) => a.date.localeCompare(b.date));
}

/** The official term with exactly these plan dates, if any. */
export function officialTerm(term: { start: ISODate; end: ISODate; breakWeeks: ISODate[] }): OfficialTerm | null {
  return UCALGARY_TERMS.find((t) => t.start === term.start && t.end === term.end && t.breakWeeks.join() === term.breakWeeks.join()) ?? null;
}

/** "Sep 7 Labour Day, Sep 30 …": the closures, for a one-line summary. */
export function closureSummary(term: OfficialTerm): string {
  return term.closures.map((c) => `${DateTime.fromISO(c.date).toFormat('LLL d')} ${c.label}`).join(', ');
}
