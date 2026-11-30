/**
 * Pure helpers for the Today card and the daily check-in (FR-24): what's on today, which blocks can be
 * checked in, missed check-ins, and the plain result line ("2 h carried to Thu") read from the diff.
 * Days are local dates in the student's zone; all date arithmetic is on calendar days (DST-safe).
 */
import { DateTime } from 'luxon';
import { applicationName, isPlaceholderCompany } from '../../lib/applications';
import { formatDate, formatHours, hoursBetween, localToUtcIso, toLocalDate, weekStartOf } from '../../lib/format';
import { classesOn } from '../../logic';
import type { CheckIn, ClassAnswer, ISODate, ISODateTime, PlanBlock, PlannerInput, RebalanceResult, ScheduleResult } from '../../types';
import { itemsByDay, itemsForWeek, tzOf, type WeekItem } from '../week/weekModel';

/** The evening check-in prompt starts at 5 pm local time. */
export const EVENING_HOUR = 17;

export type CheckInAnswer = CheckIn['results'][string];

export function isEvening(now: ISODateTime, tz: string): boolean {
  return DateTime.fromISO(now, { zone: tz }).hour >= EVENING_HOUR;
}

/** A calendar date plus `n` days. */
export function addDays(date: ISODate, n: number): ISODate {
  return DateTime.fromISO(date, { zone: 'utc' }).plus({ days: n }).toISODate() ?? date;
}

/** Everything on one local day: blocks, classes, shifts, protected time and events, by start time. */
export function itemsOn(input: PlannerInput, schedule: ScheduleResult | null, date: ISODate): WeekItem[] {
  const tz = tzOf(input);
  const ws = weekStartOf(date, tz);
  return itemsByDay(itemsForWeek(input, schedule, ws), ws, tz).find((d) => d.date === date)?.items ?? [];
}

/** Plan blocks that start on one local day. */
export function blocksOn(schedule: ScheduleResult | null, date: ISODate, tz: string): PlanBlock[] {
  return (schedule?.blocks ?? [])
    .filter((b) => toLocalDate(b.start, tz) === date)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

export interface DueItem {
  key: string;
  title: string;
  due: ISODateTime;
}

/**
 * Graded items and unsent applications due on one local day, plus the day a student chose to apply
 * by (key `b:<id>`, due at the end of that day) when it comes before the deadline.
 */
export function dueOn(input: PlannerInput, date: ISODate): DueItem[] {
  const tz = tzOf(input);
  const out: DueItem[] = [];
  for (const c of input.courses) {
    for (const d of c.deliverables) {
      if (d.due && d.status === 'scheduled' && toLocalDate(d.due, tz) === date) {
        out.push({ key: `d:${d.id}`, title: `${c.code} ${d.title}`, due: d.due });
      }
    }
  }
  for (const a of input.applications) {
    if (a.stage === 'researching' && !a.submittedAt && toLocalDate(a.deadline, tz) === date) {
      const title = isPlaceholderCompany(a.company) ? applicationName(a) : `${a.company.trim()} application`;
      out.push({ key: `a:${a.id}`, title, due: a.deadline });
    }
    if (a.stage === 'researching' && !a.submittedAt && a.applyBy === date && a.applyBy < toLocalDate(a.deadline, tz)) {
      const title = isPlaceholderCompany(a.company) ? `Apply: ${applicationName(a)}` : `Apply to ${a.company.trim()}`;
      out.push({ key: `b:${a.id}`, title, due: localToUtcIso(a.applyBy, '23:59', tz) });
    }
  }
  // Numbers in order: "application 2 of 10" before "application 10 of 10".
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title, 'en', { numeric: true }) || a.key.localeCompare(b.key));
}

export interface UpcomingDue extends DueItem {
  daysLeft: number; // 0 = today
}

/** Everything due from today through `days` days ahead, soonest first. */
export function dueWithin(input: PlannerInput, today: ISODate, days: number): UpcomingDue[] {
  const out: UpcomingDue[] = [];
  for (let n = 0; n <= days; n++) for (const d of dueOn(input, addDays(today, n))) out.push({ ...d, daysLeft: n });
  return out;
}

// ---------- check-in ----------

/** Every answer given for a day (a later check-in of the same day adds to it). */
export function answersFor(input: PlannerInput, date: ISODate): Record<string, CheckInAnswer> {
  return Object.assign({}, ...input.checkins.filter((c) => c.date === date).map((c) => c.results)) as Record<string, CheckInAnswer>;
}

export function checkedInOn(input: PlannerInput, date: ISODate): boolean {
  return input.checkins.some((c) => c.date === date);
}

/**
 * The instant to replan from. A block marked "not done" before it was due to start is over for today, so
 * planning starts after it: otherwise it would be replanned *and* carried over.
 */
export function checkinNow(blocks: PlanBlock[], results: Record<string, CheckInAnswer>, now: ISODateTime): ISODateTime {
  return blocks
    .filter((b) => results[b.id] === 'partly' || results[b.id] === 'not_done')
    .reduce((latest, b) => (DateTime.fromISO(b.end) > DateTime.fromISO(latest) ? b.end : latest), now);
}

export interface MissedCheckins {
  /** Days in a row (most recent first) that had blocks and no check-in. */
  count: number;
  /** Identifies this run, so dismissing the reminder lasts until the next check-in. */
  runKey: string;
}

/**
 * Missed check-ins in a row, up to yesterday. Only days that had blocks count, and only from `firstSeen`
 * (the first day this student could have checked in), so a brand-new plan is never nagged.
 */
export function missedCheckins(
  input: PlannerInput,
  schedule: ScheduleResult | null,
  today: ISODate,
  firstSeen: ISODate,
): MissedCheckins {
  const tz = tzOf(input);
  const dates = input.checkins.map((c) => c.date).sort();
  const last = dates.at(-1) ?? null;
  const from = dates.length > 0 && dates[0] < firstSeen ? dates[0] : firstSeen;
  const reviewed = new Set(input.weeklyReviews.map((r) => r.weekStart));

  const byDay = new Map<ISODate, PlanBlock[]>();
  for (const b of schedule?.blocks ?? []) {
    const day = toLocalDate(b.start, tz);
    if (day < from || day >= today || (last !== null && day <= last)) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), b]);
  }
  let count = 0;
  for (const day of [...byDay.keys()].sort().reverse()) {
    // A reviewed week, or a day already ticked off, isn't a missed one.
    if (reviewed.has(weekStartOf(day, tz)) || (byDay.get(day) ?? []).every((b) => b.done)) break;
    count += 1;
  }
  return { count, runKey: last ?? 'none' };
}

// ---------- result line ----------

export interface CarrySummary {
  /** Where unfinished hours went, by local day. */
  placed: { date: ISODate; hours: number }[];
  placedH: number;
  unplacedH: number;
  /** How many blocks weren't finished. */
  unfinished: number;
}

/** Reads the carry-over out of a check-in rebalance: new `carry:` blocks, or the unfinished blocks themselves moving. */
export function carrySummary(checkin: CheckIn, result: RebalanceResult, tz: string): CarrySummary {
  const unfinished = new Set(
    Object.entries(checkin.results)
      .filter(([, v]) => v !== 'done')
      .map(([id]) => id),
  );
  const { diff, schedule } = result;
  const byDay = new Map<ISODate, number>();
  const place = (start: ISODateTime, end: ISODateTime) => {
    const day = toLocalDate(start, tz);
    byDay.set(day, (byDay.get(day) ?? 0) + hoursBetween(start, end));
  };
  const carried = diff.added.filter((b) => b.taskId.startsWith('carry:'));
  for (const b of carried) place(b.start, b.end);
  for (const m of diff.moved) if (unfinished.has(m.blockId)) place(m.to.start, m.to.end);

  const carryTasks = new Set([...carried.map((b) => b.taskId), ...schedule.unplaced.map((u) => u.taskId)]);
  const unplacedCarry = schedule.unplaced.filter((u) => u.taskId.startsWith('carry:') && unfinished.has(u.taskId.slice('carry:'.length)));
  const dropped = diff.removed.filter((b) => unfinished.has(b.id) && !carryTasks.has(`carry:${b.id}`));

  const placed = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => ({ date, hours }));
  return {
    placed,
    placedH: placed.reduce((s, p) => s + p.hours, 0),
    unplacedH:
      unplacedCarry.reduce((s, u) => s + u.hours, 0) + dropped.reduce((s, b) => s + hoursBetween(b.start, b.end), 0),
    unfinished: unfinished.size,
  };
}

/** "to later today", "to Thu" within a week, else "to Thu, Dec 3". */
function toDay(date: ISODate, today: ISODate, tz: string): string {
  if (date === today) return 'to later today';
  const full = formatDate(date, tz);
  return `to ${date < addDays(today, 7) ? full.split(',')[0] : full}`;
}

/** "2 h carried to Thu." / "3 h carried over: 2 h to Thu, 1 h to Sat." */
export function carryLine(s: CarrySummary, today: ISODate, tz: string): string {
  if (s.unfinished === 0) return 'All checked off. Nothing to carry over.';
  const left = s.unplacedH > 0 ? `${formatHours(s.unplacedH)} couldn't be placed yet.` : '';
  if (s.placed.length === 0) return left || 'Nothing had to be carried over.';
  const line =
    s.placed.length === 1
      ? `${formatHours(s.placedH)} carried ${toDay(s.placed[0].date, today, tz)}.`
      : `${formatHours(s.placedH)} carried over: ${s.placed.map((p) => `${formatHours(p.hours)} ${toDay(p.date, today, tz)}`).join(', ')}.`;
  return left ? `${line} ${left}` : line;
}

/** "2 done · 1 partly · 1 not done". */
export function answerCounts(results: Record<string, CheckInAnswer>): string {
  const n = (a: CheckInAnswer) => Object.values(results).filter((v) => v === a).length;
  const parts: [number, string][] = [
    [n('done'), 'done'],
    [n('partly'), 'partly'],
    [n('not_done'), 'not done'],
  ];
  return parts
    .filter(([c]) => c > 0)
    .map(([c, w]) => `${c} ${w}`)
    .join(' · ');
}

/** A class that happened today, to ask about in the check-in. */
export interface ClassToAsk {
  key: string;                 // '<courseId>@<HH:MM>', as saved in CheckIn.classes
  courseId: string;
  code: string;
  name: string;
  start: ISODateTime;
  end: ISODateTime;
}

/** Today's classes (cancelled ones too, so the answer can be changed), in time order. */
export function classesToAsk(input: PlannerInput, date: ISODate, tz: string): ClassToAsk[] {
  return classesOn(input, date, { withCancelled: true }).map((o) => ({
    key: o.key,
    courseId: o.course.id,
    code: o.course.code,
    name: o.course.name,
    start: localToUtcIso(date, o.slot.start, tz),
    end: localToUtcIso(o.slot.end < o.slot.start ? nextDay(date) : date, o.slot.end, tz),
  }));
}

const nextDay = (date: ISODate) => DateTime.fromISO(date).plus({ days: 1 }).toISODate() ?? date;

/** What the student said about each class on a day. */
export function classAnswersOn(input: PlannerInput, date: ISODate): Record<string, ClassAnswer> {
  return Object.assign({}, ...input.checkins.filter((c) => c.date === date).map((c) => c.classes ?? {})) as Record<string, ClassAnswer>;
}
