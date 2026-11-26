/**
 * Roster import: the editable rows, their checks, and how they become confirmed shifts. Pure.
 * Times typed here are local wall time; `shiftsFromRoster` turns them into UTC (DST-safe, overnight-safe).
 */
import { DateTime } from 'luxon';
import { shiftsFromRoster } from '../../lib/fromExtraction';
import { toLocalDate } from '../../lib/format';
import type { ExtractedRoster, HHMM, ISODate, PlannerInput, Shift } from '../../types';
import { LOW_CONFIDENCE, durationHours, isValidTime, newKey } from '../onboarding/model';
import { daysOfWeek, defaultWeek, localTime, semesterWeeks, shiftsForWeek, tzOf } from '../week/weekModel';

export interface RosterRow {
  key: string;
  date: ISODate | ''; // '' = no day in this week yet
  start: string;
  end: string;
  /** AI confidence 0..1; null = typed by the student or marked "Looks right". */
  confidence: number | null;
}

/** A shift from another job that week. Confirming a roster replaces the whole week, so these are kept unless unticked. */
export interface OtherShift {
  key: string;
  shift: Shift;
  /** True when it only comes from the usual week. */
  estimated: boolean;
  keep: boolean;
}

// ---------- choosing the week and job ----------

/** The week to open on: `?week=` when it is in the term, else this week. Any day of a week works. */
export function weekFromQuery(value: string | null, input: PlannerInput): ISODate {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const monday = DateTime.fromISO(value).startOf('week').toISODate();
    if (monday && semesterWeeks(input).includes(monday)) return monday;
  }
  return defaultWeek(input);
}

/** Weeks offered: from this week on, plus the one asked for. */
export function weekChoices(input: PlannerInput, chosen: ISODate): ISODate[] {
  const current = defaultWeek(input);
  const weeks = semesterWeeks(input).filter((w) => w >= current || w === chosen);
  return weeks.includes(chosen) ? weeks : [chosen, ...weeks];
}

const sameJob = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Confirmed shifts of this job already in the plan for the week (they will be replaced). */
export function alreadyConfirmed(input: PlannerInput, weekStart: ISODate, job: string): number {
  return shiftsForWeek(input, weekStart).filter((s) => s.confirmed && sameJob(s.jobLabel, job)).length;
}

/** Shifts from the student's other jobs that week, listed or estimated. */
export function otherShifts(input: PlannerInput, weekStart: ISODate, job: string): OtherShift[] {
  const tz = tzOf(input);
  return shiftsForWeek(input, weekStart)
    .filter((s) => !sameJob(s.jobLabel, job))
    .flatMap((s) => {
      const listed = input.shifts.find((x) => x.jobLabel === s.jobLabel && x.start === s.start && x.end === s.end);
      const shift =
        listed ??
        shiftsFromRoster(
          { shifts: [{ date: toLocalDate(s.start, tz), start: localTime(s.start, tz), end: localTime(s.end, tz), confidence: 1 }], warnings: [] },
          weekStart,
          tz,
          s.jobLabel,
          s.offCampus,
        )[0];
      if (!shift) return [];
      return [{ key: newKey('other'), shift: { ...shift, confirmed: true }, estimated: !s.confirmed, keep: true }];
    });
}

// ---------- rows ----------

export function blankRosterRow(date: ISODate): RosterRow {
  return { key: newKey('roster'), date, start: '17:00', end: '21:00', confidence: null };
}

/** '9:00' → '09:00', '17:30:00' → '17:30'; '' when it isn't a time. */
function normaliseTime(value: unknown): HHMM | '' {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(typeof value === 'string' ? value.trim() : '');
  const time = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  return isValidTime(time) ? time : '';
}

/** Rows from the reader. Anything unreadable or outside the week is left blank for the student to fill in. */
export function rowsFromRoster(x: ExtractedRoster, weekStart: ISODate): RosterRow[] {
  const days = daysOfWeek(weekStart);
  return (Array.isArray(x.shifts) ? x.shifts : []).map((s) => ({
    key: newKey('roster'),
    date: days.includes(s.date) ? s.date : '',
    start: normaliseTime(s.start),
    end: normaliseTime(s.end),
    confidence: typeof s.confidence === 'number' ? s.confidence : 0,
  }));
}

/** Rows for "Type it in instead": the job's usual shifts that week, or one blank row. */
export function manualRows(input: PlannerInput, weekStart: ISODate, job: string): RosterRow[] {
  const tz = tzOf(input);
  const usual = shiftsForWeek(input, weekStart).filter((s) => sameJob(s.jobLabel, job));
  if (usual.length === 0) return [blankRosterRow(weekStart)];
  return usual.map((s) => ({ key: newKey('roster'), date: toLocalDate(s.start, tz), start: localTime(s.start, tz), end: localTime(s.end, tz), confidence: null }));
}

export function isLowConfidence(row: RosterRow): boolean {
  return row.confidence !== null && row.confidence < LOW_CONFIDENCE;
}

export function isOvernight(row: RosterRow): boolean {
  return isValidTime(row.start) && isValidTime(row.end) && row.end < row.start;
}

export function rowHours(row: RosterRow): number {
  return row.start === row.end ? 0 : durationHours(row.start, row.end);
}

// ---------- checks ----------

interface Span {
  from: number;
  to: number;
}

function span(row: RosterRow): Span | null {
  if (!row.date || !isValidTime(row.start) || !isValidTime(row.end) || row.start === row.end) return null;
  const day = DateTime.fromISO(row.date, { zone: 'utc' }).toMillis() / 60_000;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const from = day + minutes(row.start);
  return { from, to: from + durationHours(row.start, row.end) * 60 };
}

/** Problems that stop Confirm, keyed `<row key>.date` / `.start` / `.end`, or `rows`. */
export function rosterErrors(rows: RosterRow[], others: OtherShift[], weekStart: ISODate): Record<string, string> {
  const errors: Record<string, string> = {};
  const days = daysOfWeek(weekStart);
  if (rows.length === 0 && !others.some((o) => o.keep)) errors.rows = "Juggle can't mark a whole week off yet, so this week keeps its estimated shifts. Add a shift to confirm it.";
  rows.forEach((r, i) => {
    if (!days.includes(r.date)) errors[`${r.key}.date`] = 'Pick a day in this week.';
    if (!isValidTime(r.start)) errors[`${r.key}.start`] = 'Enter a start time.';
    if (!isValidTime(r.end)) errors[`${r.key}.end`] = 'Enter an end time.';
    else if (r.start === r.end) errors[`${r.key}.end`] = 'End the shift at a different time than it starts.';
    const a = span(r);
    if (!a) return;
    const clash = rows.slice(0, i).some((other) => {
      const b = span(other);
      return b !== null && a.from < b.to && b.from < a.to;
    });
    if (clash && !errors[`${r.key}.start`]) errors[`${r.key}.start`] = 'This overlaps another shift above.';
  });
  return errors;
}

/** The week's confirmed shifts: this roster plus the other jobs' shifts that are kept. Call only without errors. */
export function confirmedShifts(
  rows: RosterRow[],
  others: OtherShift[],
  input: PlannerInput,
  weekStart: ISODate,
  job: string,
  offCampus: boolean,
): Shift[] {
  const own = shiftsFromRoster(
    { shifts: rows.map((r) => ({ date: r.date, start: r.start, end: r.end, confidence: r.confidence ?? 1 })), warnings: [] },
    weekStart,
    tzOf(input),
    job.trim(),
    offCampus,
  );
  return [...own, ...others.filter((o) => o.keep).map((o) => o.shift)].sort((a, b) => a.start.localeCompare(b.start));
}
