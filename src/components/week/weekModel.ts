/**
 * Pure helpers for the This week screen: semester weeks, and everything that happens in one week
 * (plan blocks, classes, shifts, protected time, one-off events), merged and sorted per day.
 * Times in data are UTC ISO; days are computed in the student's time zone.
 */
import { DateTime } from 'luxon';
import { DEFAULT_TIMEZONE, formatTimeRange, toLocalDate, todayIso, weekStartOf } from '../../lib/format';
import { occursInWeek } from '../../logic/time';
import type { HHMM, ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, Weekday, WeeklySlot } from '../../types';
import { classAnswer, classItemId, isStudyFree, noClassOn, skippedClasses } from '../../logic/classes';
import { protectedIn } from '../../logic/limits';

export const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY_OFFSET: Record<Weekday, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };

export function tzOf(input: PlannerInput): string {
  return input.profile.timezone || DEFAULT_TIMEZONE;
}

/** Mondays of every week in the semester (from the week of `semesterStart` to the week of `semesterEnd`). */
export function semesterWeeks(input: PlannerInput): ISODate[] {
  const out: ISODate[] = [];
  let cur = DateTime.fromISO(input.semesterStart).startOf('week');
  const end = DateTime.fromISO(input.semesterEnd);
  if (!cur.isValid || !end.isValid) return out;
  while (cur <= end && out.length < 60) {
    out.push(cur.toISODate() ?? '');
    cur = cur.plus({ weeks: 1 });
  }
  return out;
}

/** 1-based week of term for a Monday. */
export function weekNumberOf(input: PlannerInput, weekStart: ISODate): number {
  const first = DateTime.fromISO(input.semesterStart).startOf('week');
  const ws = DateTime.fromISO(weekStart);
  return Math.floor(Math.round(ws.diff(first, 'days').days) / 7) + 1;
}

/** The week to open on: this week, clamped to the semester. */
export function defaultWeek(input: PlannerInput, today: ISODate = todayIso(tzOf(input))): ISODate {
  const weeks = semesterWeeks(input);
  if (weeks.length === 0) return weekStartOf(today, tzOf(input));
  const current = weekStartOf(today, tzOf(input));
  if (current < weeks[0]) return weeks[0];
  if (current > weeks[weeks.length - 1]) return weeks[weeks.length - 1];
  return current;
}

/** The 7 local dates of a week, Monday first. */
export function daysOfWeek(weekStart: ISODate): ISODate[] {
  const ws = DateTime.fromISO(weekStart);
  return WEEKDAYS.map((_, i) => ws.plus({ days: i }).toISODate() ?? '');
}

/**
 * Whether a weekly slot runs in the week of `weekStart` (biweekly = odd weeks; a block-week class only
 * on its own dates). The scheduler's own rule, so the calendar never shows a class it doesn't plan around.
 */
export function slotRuns(slot: WeeklySlot, weekNumber: number, weekStart: ISODate): boolean {
  return occursInWeek(slot, weekNumber, weekStart);
}

/** A weekly slot made concrete for a week, as UTC ISO (end on the next day if it crosses midnight). */
export function slotInstance(slot: { day: Weekday; start: HHMM; end: HHMM }, weekStart: ISODate, tz: string): { start: ISODateTime; end: ISODateTime } {
  const date = DateTime.fromISO(weekStart, { zone: tz }).plus({ days: DAY_OFFSET[slot.day] }).toISODate() ?? weekStart;
  const start = DateTime.fromISO(`${date}T${slot.start}`, { zone: tz });
  let end = DateTime.fromISO(`${date}T${slot.end}`, { zone: tz });
  if (end <= start) end = end.plus({ days: 1 });
  return { start: toUtc(start), end: toUtc(end) };
}

function toUtc(dt: DateTime): ISODateTime {
  return dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
}

/** Local "HH:mm" of a UTC instant. */
export function localTime(value: ISODateTime, tz: string): HHMM {
  return DateTime.fromISO(value, { zone: tz }).toFormat('HH:mm');
}

/** [start, end) of a week in UTC ms. */
function weekBounds(weekStart: ISODate, tz: string): [number, number] {
  const ws = DateTime.fromISO(weekStart, { zone: tz });
  return [ws.toMillis(), ws.plus({ weeks: 1 }).toMillis()];
}

function inWeek(value: ISODateTime, bounds: [number, number]): boolean {
  const t = DateTime.fromISO(value).toMillis();
  return t >= bounds[0] && t < bounds[1];
}

// ---------- items ----------

interface ItemBase {
  id: string;
  start: ISODateTime;
  end: ISODateTime;
  title: string;
}

export type WeekItem =
  | (ItemBase & { kind: 'block'; block: PlanBlock })
  | (ItemBase & { kind: 'class'; detail: string })
  | (ItemBase & { kind: 'shift'; projected: boolean; offCampus: boolean })
  | (ItemBase & { kind: 'protected' })
  | (ItemBase & { kind: 'event' });

export interface ProjectedShift {
  jobLabel: string;
  offCampus: boolean;
  start: ISODateTime;
  end: ISODateTime;
  confirmed: boolean;
}

/**
 * Shifts shown for a week: the listed shifts when any of them is confirmed; otherwise the usual
 * week (`shiftPatterns`) as estimates, plus any unconfirmed listed shifts.
 */
export function shiftsForWeek(input: PlannerInput, weekStart: ISODate): ProjectedShift[] {
  const tz = tzOf(input);
  const bounds = weekBounds(weekStart, tz);
  const listed = input.shifts.filter((s) => inWeek(s.start, bounds));
  if (listed.some((s) => s.confirmed)) {
    return listed.map((s) => ({ jobLabel: s.jobLabel, offCampus: s.offCampus, start: s.start, end: s.end, confirmed: s.confirmed }));
  }
  const fromPattern: ProjectedShift[] = input.shiftPatterns.map((p) => ({
    jobLabel: p.jobLabel,
    offCampus: p.offCampus,
    ...slotInstance(p, weekStart, tz),
    confirmed: false,
  }));
  const seen = new Set(fromPattern.map((s) => `${s.start}|${s.end}`));
  const extra = listed
    .filter((s) => !seen.has(`${s.start}|${s.end}`))
    .map((s) => ({ jobLabel: s.jobLabel, offCampus: s.offCampus, start: s.start, end: s.end, confirmed: false }));
  return [...fromPattern, ...extra].sort((a, b) => a.start.localeCompare(b.start));
}

/** True when the week's shifts come from the real roster. */
export function weekHasConfirmedShifts(input: PlannerInput, weekStart: ISODate): boolean {
  const bounds = weekBounds(weekStart, tzOf(input));
  return input.shifts.some((s) => s.confirmed && inWeek(s.start, bounds));
}

const KIND_ORDER: Record<WeekItem['kind'], number> = { class: 0, shift: 1, protected: 2, event: 3, block: 4 };

/** Everything in a week, sorted by start. */
export function itemsForWeek(input: PlannerInput, schedule: ScheduleResult | null, weekStart: ISODate): WeekItem[] {
  const tz = tzOf(input);
  const bounds = weekBounds(weekStart, tz);
  const n = weekNumberOf(input, weekStart);
  const isBreak = input.breakWeeks.includes(weekStart);
  const items: WeekItem[] = [];

  for (const b of schedule?.blocks ?? []) {
    if (inWeek(b.start, bounds)) items.push({ kind: 'block', id: `block:${b.id}`, start: b.start, end: b.end, title: b.title, block: b });
  }
  if (!isBreak) {
    const skipped = new Set(skippedClasses(input));
    for (const c of input.courses) {
      c.classMeetings.forEach((m, i) => {
        if (!slotRuns(m, n, weekStart)) return;
        const at = slotInstance(m, weekStart, tz);
        const date = toLocalDate(at.start, tz);
        // A class the student agreed to miss (for work, say) isn't drawn over what replaced it.
        if (skipped.has(classItemId(c.id, date, m.start))) return;
        if (date > input.semesterEnd || date < input.semesterStart) return;
        // Nor on a day the university has none (a closure, or after the last day of classes), or when
        // it was cancelled: the plan treats those as free time, so the calendar must too.
        if (noClassOn(input, date) || classAnswer(input, c.id, date, m.start) === 'cancelled') return;
        items.push({ kind: 'class', id: `class:${c.id}:${i}`, ...at, title: c.code, detail: c.name });
      });
    }
  }
  shiftsForWeek(input, weekStart).forEach((s, i) => {
    items.push({
      kind: 'shift',
      id: `shift:${i}:${s.start}`,
      start: s.start,
      end: s.end,
      title: s.jobLabel,
      projected: !s.confirmed,
      offCampus: s.offCampus,
    });
  });
  // Where it sits this week: a block the student moved is drawn where the rules keep it free.
  for (const p of protectedIn(input, weekStart)) {
    if (!slotRuns(p, n, weekStart)) continue;
    items.push({ kind: 'protected', id: `protected:${p.id}`, ...slotInstance(p, weekStart, tz), title: p.label });
  }
  for (const e of input.oneOffEvents) {
    // Time kept free of study is marked on its day (noStudyOn), not drawn as something booked.
    if (!isStudyFree(e) && inWeek(e.start, bounds)) items.push({ kind: 'event', id: `event:${e.id}`, start: e.start, end: e.end, title: e.title });
  }

  return items.sort(
    (a, b) => a.start.localeCompare(b.start) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id.localeCompare(b.id),
  );
}

/** Items grouped by local day, Monday first (every day present, possibly empty). */
export function itemsByDay(items: WeekItem[], weekStart: ISODate, tz: string): { date: ISODate; items: WeekItem[] }[] {
  const days = daysOfWeek(weekStart).map((date) => ({ date, items: [] as WeekItem[] }));
  const index = new Map(days.map((d, i) => [d.date, i]));
  for (const item of items) {
    const i = index.get(toLocalDate(item.start, tz));
    if (i !== undefined) days[i].items.push(item);
  }
  return days;
}

/** The Mondays of the calendar weeks that the seven days from `start` fall in (one or two). */
export function weeksTouched(start: ISODate): ISODate[] {
  const first = DateTime.fromISO(start).startOf('week');
  const last = DateTime.fromISO(start).plus({ days: 6 }).startOf('week');
  return [...new Set([first, last].map((d) => d.toISODate() ?? start))];
}

/** The seven days from `start`, whatever weekday that is: a rolling week reaches into the next one. */
export function daysFrom(input: PlannerInput, schedule: ScheduleResult | null, start: ISODate, tz: string): { date: ISODate; items: WeekItem[] }[] {
  return itemsByDay(weeksTouched(start).flatMap((w) => itemsForWeek(input, schedule, w)), start, tz);
}

/**
 * Where the week view opens when nothing else is asked for: today, so days already gone aren't shown.
 * Before or after the term, the nearest week of term.
 */
export function homeStart(input: PlannerInput, today: ISODate): ISODate {
  const nearest = defaultWeek(input, today);
  return nearest === weekStartOf(today, tzOf(input)) ? today : nearest;
}

/**
 * The first day the week view shows. `?from=` is that day exactly (the arrows, or a past day picked by
 * hand). `?week=` is a link to a week: another week starts on its Monday, this week starts today.
 */
export function viewStart(input: PlannerInput, today: ISODate, from: string | null, week: string | null): ISODate {
  const weeks = semesterWeeks(input);
  const home = homeStart(input, today);
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from) && DateTime.fromISO(from).isValid && weeks.length > 0) {
    const monday = weekFromParam(from, weeks, home);
    // Outside the term, the nearest week of term; inside it, the day asked for.
    return monday === DateTime.fromISO(from).startOf('week').toISODate() ? from : monday;
  }
  const nearest = defaultWeek(input, today);
  const monday = weekFromParam(week, weeks, nearest);
  return monday === nearest ? home : monday;
}

/** Distinct job labels from the usual week and the roster (usual week first). */
export function jobLabels(input: PlannerInput): string[] {
  const out: string[] = [];
  for (const l of [...input.shiftPatterns.map((p) => p.jobLabel), ...input.shifts.map((s) => s.jobLabel)]) {
    if (l && !out.includes(l)) out.push(l);
  }
  return out;
}

/** Whether a job is off-campus, from the usual week or the roster (default true). */
export function jobOffCampus(input: PlannerInput, jobLabel: string): boolean {
  const p = input.shiftPatterns.find((x) => x.jobLabel === jobLabel) ?? input.shifts.find((x) => x.jobLabel === jobLabel);
  return p ? p.offCampus : true;
}

/**
 * The week a `?week=YYYY-MM-DD` link asks for: the Monday of that date, clamped to the semester.
 * Missing or unreadable values give `fallback` (this week).
 */
export function weekFromParam(value: string | null, weeks: ISODate[], fallback: ISODate): ISODate {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const date = DateTime.fromISO(value);
  if (!date.isValid || weeks.length === 0) return fallback;
  const monday = date.startOf('week').toISODate() ?? fallback;
  if (monday < weeks[0]) return weeks[0];
  if (monday > weeks[weeks.length - 1]) return weeks[weeks.length - 1];
  return monday;
}

/** "No study" or "No study 2 to 6 pm" for a day kept free of study; null otherwise. */
export function noStudyOn(input: PlannerInput, date: ISODate): string | null {
  const tz = tzOf(input);
  const mine = input.oneOffEvents.filter((e) => isStudyFree(e) && toLocalDate(e.start, tz) === date);
  if (!mine.length) return null;
  if (mine.some((e) => e.id.startsWith('free-day:'))) return 'No study';
  return `No study ${mine.map((e) => formatTimeRange(e.start, e.end, tz)).join(', ')}`;
}
