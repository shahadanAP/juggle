/**
 * Pure helpers for What-if (FR-11): the "extra work hours" and "move a due date" forms, where an extra
 * shift could go, and comparing the two forecasts. No workload maths here: that's `whatIf()`.
 */
import { DateTime } from 'luxon';
import { formatPercent, localToUtcIso, toLocalDate, weekStartOf } from '../../lib/format';
import { STATUS_WORD } from '../../lib/status';
import type { ChangeEvent, Deliverable, ISODate, ISODateTime, PlannerInput, Shift, WeekLoad } from '../../types';
import { NEW_JOB, type Errors } from '../week/changeForms';
import {
  daysOfWeek,
  itemsForWeek,
  jobLabels,
  jobOffCampus,
  localTime,
  semesterWeeks,
  shiftsForWeek,
  tzOf,
  weekHasConfirmedShifts,
} from '../week/weekModel';

const EARLIEST_MIN = 8 * 60;
const LATEST_MIN = 22 * 60;
/** Days to try for an extra shift: the weekend first, then Friday back to Monday. */
const DAY_ORDER = [5, 6, 4, 3, 2, 1, 0];

export interface WorkValues {
  weekStart: ISODate;
  hours: string;
  date: ISODate;
  start: string;
  jobLabel: string;
  newJob: string;
  offCampus: boolean;
}

export interface DueValues {
  deliverableId: string;
  date: ISODate;
  time: string;
}

let counter = 0;
function shiftId(): string {
  counter += 1;
  return `shift-whatif-${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Semester weeks from the current one on. */
export function upcomingWeeks(input: PlannerInput, today: ISODate): ISODate[] {
  const current = weekStartOf(today, tzOf(input));
  return semesterWeeks(input).filter((w) => w >= current);
}

// ---------- extra work hours ----------

export function parseShiftHours(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n >= 0.5 && n <= 16 ? n : null;
}

/** [start, end) in UTC, or null when the start isn't valid. The end counts real hours (DST-safe). */
export function shiftTimes(date: ISODate, start: string, hours: number, tz: string): { start: ISODateTime; end: ISODateTime } | null {
  const s = localToUtcIso(date, start, tz);
  if (!s) return null;
  const end = DateTime.fromISO(s, { zone: 'utc' }).plus({ minutes: Math.round(hours * 60) });
  return { start: s, end: end.toISO({ suppressMilliseconds: true }) ?? '' };
}

/** Classes, shifts, protected time and events that overlap a time (study blocks can move, so they don't count). */
export function clashes(input: PlannerInput, weekStart: ISODate, at: { start: ISODateTime; end: ISODateTime }): string[] {
  const s = Date.parse(at.start);
  const e = Date.parse(at.end);
  return itemsForWeek(input, null, weekStart)
    .filter((i) => s < Date.parse(i.end) && Date.parse(i.start) < e)
    .map((i) => (i.kind === 'protected' ? `protected time (${i.title})` : i.kind === 'shift' ? `your ${i.title} shift` : i.title));
}

/** A day and start time in the week where the hours fit around everything fixed; Saturday 10 am if nothing fits. */
export function suggestSlot(input: PlannerInput, weekStart: ISODate, hours: number, now: ISODateTime): { date: ISODate; start: string } {
  const tz = tzOf(input);
  const days = daysOfWeek(weekStart);
  const today = toLocalDate(now, tz);
  for (const n of DAY_ORDER) {
    for (let m = EARLIEST_MIN; m + hours * 60 <= LATEST_MIN; m += 30) {
      const start = `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 === 0 ? '00' : '30'}`;
      const at = shiftTimes(days[n], start, hours, tz);
      if (at && Date.parse(at.start) > Date.parse(now) && clashes(input, weekStart, at).length === 0) return { date: days[n], start };
    }
  }
  const fallback = days[5] >= today ? days[5] : days[6];
  return { date: fallback, start: '10:00' };
}

export function emptyWork(input: PlannerInput, weekStart: ISODate, now: ISODateTime): WorkValues {
  const job = jobLabels(input)[0] ?? '';
  return {
    weekStart,
    hours: '8',
    ...suggestSlot(input, weekStart, 8, now),
    jobLabel: job || NEW_JOB,
    newJob: '',
    offCampus: job ? jobOffCampus(input, job) : true,
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateWork(v: WorkValues, input: PlannerInput, now: ISODateTime): Errors {
  const errors: Errors = {};
  const tz = tzOf(input);
  const hours = parseShiftHours(v.hours);
  if (hours === null) errors.hours = 'Enter between 0.5 and 16 hours.';
  if (!daysOfWeek(v.weekStart).includes(v.date)) errors.date = 'Pick a day in this week.';
  if (!TIME.test(v.start)) errors.start = 'Enter a start time.';
  if (v.jobLabel === NEW_JOB && !v.newJob.trim()) errors.newJob = 'Name the job, e.g. "Cafe".';
  if (hours !== null && !errors.date && !errors.start) {
    const at = shiftTimes(v.date, v.start, hours, tz);
    const midnight = DateTime.fromISO(v.date, { zone: tz }).plus({ days: 1 });
    if (!at || Date.parse(at.end) > midnight.toMillis()) errors.start = 'Start earlier or add fewer hours, so it ends by midnight.';
    else if (Date.parse(at.start) <= Date.parse(now)) errors.start = "Pick a time that's still ahead.";
  }
  return errors;
}

/**
 * The change for an extra shift, best first. A confirmed shift replaces the usual week's estimates for its
 * week, so in a week without a roster the extra shift is added as an estimate. If the forecast doesn't
 * count that, the second choice lists the usual shifts plus the extra one as that week's roster.
 */
export function workChanges(v: WorkValues, input: PlannerInput): ChangeEvent[] {
  const tz = tzOf(input);
  const at = shiftTimes(v.date, v.start, parseShiftHours(v.hours) ?? 0, tz);
  if (!at) return [];
  const confirmed = weekHasConfirmedShifts(input, v.weekStart) || input.shiftPatterns.length === 0;
  const shift: Shift = {
    id: shiftId(),
    jobLabel: v.jobLabel === NEW_JOB ? v.newJob.trim() : v.jobLabel,
    offCampus: v.offCampus,
    ...at,
    confirmed,
  };
  if (confirmed) return [{ type: 'add_shift', shift }];
  const usual: Shift[] = shiftsForWeek(input, v.weekStart).map((s, i) => ({ ...s, id: `${shift.id}-usual-${i + 1}`, confirmed: true }));
  return [
    { type: 'add_shift', shift },
    { type: 'confirm_week_shifts', weekStart: v.weekStart, shifts: [...usual, { ...shift, confirmed: true }] },
  ];
}

// ---------- move a due date ----------

export interface DueOption {
  deliverable: Deliverable;
  label: string;
}

/** Graded items that aren't done and are still ahead (or have no date yet). */
export function movableDeliverables(input: PlannerInput, now: ISODateTime): DueOption[] {
  return input.courses
    .flatMap((c) => c.deliverables.map((deliverable) => ({ deliverable, label: `${c.code} ${deliverable.title}` })))
    .filter(({ deliverable: d }) => d.status === 'TBA' || (d.status === 'scheduled' && d.due !== null && Date.parse(d.due) > Date.parse(now)))
    .sort((a, b) => (a.deliverable.due ?? '9').localeCompare(b.deliverable.due ?? '9') || a.label.localeCompare(b.label));
}

export function dueValues(d: Deliverable | undefined, tz: string): DueValues {
  return {
    deliverableId: d?.id ?? '',
    date: d?.due ? toLocalDate(d.due, tz) : '',
    time: d?.due ? localTime(d.due, tz) : '23:59',
  };
}

export function validateDue(v: DueValues, options: DueOption[], tz: string, now: ISODateTime): Errors {
  const errors: Errors = {};
  const picked = options.find((o) => o.deliverable.id === v.deliverableId);
  if (!picked) errors.deliverableId = 'Choose what moves.';
  if (!DATE.test(v.date)) errors.date = 'Choose a date.';
  if (!TIME.test(v.time)) errors.time = 'Enter a time.';
  if (picked && !errors.date && !errors.time) {
    const due = Date.parse(localToUtcIso(v.date, v.time, tz));
    if (due <= Date.parse(now)) errors.date = "Pick a date that's still ahead.";
    else if (picked.deliverable.due && Date.parse(picked.deliverable.due) === due) errors.date = 'This is the current date. Pick a different one.';
  }
  return errors;
}

export function dueChange(v: DueValues, options: DueOption[], tz: string): ChangeEvent | null {
  const picked = options.find((o) => o.deliverable.id === v.deliverableId);
  if (!picked) return null;
  return { type: 'edit_deliverable', deliverable: { ...picked.deliverable, due: localToUtcIso(v.date, v.time, tz), status: 'scheduled' } };
}

// ---------- comparing ----------

export interface WeekPair {
  before: WeekLoad;
  after: WeekLoad;
  changed: boolean;
}

/** Weeks of both forecasts matched by date. */
export function pairWeeks(before: WeekLoad[], after: WeekLoad[]): WeekPair[] {
  const byStart = new Map(after.map((w) => [w.weekStart, w]));
  return before.flatMap((b) => {
    const a = byStart.get(b.weekStart);
    if (!a) return [];
    const differs = (x: number, y: number) => Math.abs(x - y) > 0.049;
    return [
      {
        before: b,
        after: a,
        changed:
          b.status !== a.status ||
          differs(b.demandH, a.demandH) ||
          differs(b.capacityH, a.capacityH) ||
          b.overWorkCap !== a.overWorkCap ||
          b.sameDayFlags.join() !== a.sameDayFlags.join(),
      },
    ];
  });
}

/** Whether the extra work shows up in its week's forecast. */
export function countsWork(before: WeekLoad[], after: WeekLoad[], weekStart: ISODate): boolean {
  const b = before.find((w) => w.weekStart === weekStart);
  const a = after.find((w) => w.weekStart === weekStart);
  return !b || !a || a.capacityH < b.capacityH - 0.01 || b.capacityH <= 0;
}

/** "Week 6 goes from Tight (92%) to Overloaded (118%)." for the weeks that change the most. */
export function comparisonLines(pairs: WeekPair[]): string[] {
  const changed = pairs.filter((p) => p.changed);
  const weight = (p: WeekPair) => (p.before.status !== p.after.status ? 100 : 0) + Math.abs(p.after.load - p.before.load);
  return [...changed]
    .sort((a, b) => weight(b) - weight(a) || a.before.weekStart.localeCompare(b.before.weekStart))
    .slice(0, 3)
    .map((p) => {
      const n = p.before.weekNumber;
      const from = formatPercent(p.before.load);
      const to = formatPercent(p.after.load);
      return p.before.status === p.after.status
        ? `Week ${n} stays ${STATUS_WORD[p.after.status]}: ${from} of your free time before, ${to} after.`
        : `Week ${n} goes from ${STATUS_WORD[p.before.status]} (${from}) to ${STATUS_WORD[p.after.status]} (${to}).`;
    });
}
