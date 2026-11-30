// The calendar's rules, in one place, for dragging, the editor and the assistant alike: nothing is
// put in the past, study ends before its deadline, and nothing overlaps sleep, a class, a shift,
// protected time, an event or another block. A refusal says why, and `nearestFree` says where instead.
import { DateTime } from 'luxon';
import type { ISODateTime, PlannerInput, ScheduleResult } from '../types/index.js';
import { busyNamed, overlaps, type Interval } from './busy.js';
import { applicationLabel } from './demand.js';
import { DUE_BUFFER_MIN } from './rescue.js';
import { studySlots } from './slots.js';
import { schedulerTasks } from './tasks.js';
import { instantMs, localDateOf, toIso, zoneOf } from './time.js';

const MIN_MS = 60_000;
const STEP_MIN = 15;
const SEARCH_DAYS = 14;

export interface Span {
  start: ISODateTime;
  end: ISODateTime;
}

export interface Placement extends Span {
  /** The block being moved, so it never counts as in its own way. */
  blockId?: string;
  /** The work it is for: its deadline applies. */
  taskId?: string;
  /** Where it was: changing only the end of something already started is allowed. */
  was?: Span;
  /** The student agreed to use sleep time for it. Only they can: nothing is planned there otherwise. */
  sleepOk?: boolean;
  /** Likewise their protected time. */
  protectedOk?: boolean;
  /** Time kept free of study: always fine for a shift or a plan, and for study when they say so. */
  freeOk?: boolean;
}

/** The one refusal the student can overrule. */
export const SLEEP_PROBLEM = 'That’s in your sleep time.';

export interface Deadline {
  due: ISODateTime;
  /** The last moment study for it may end. */
  byMs: number;
  name: string;
}

/** The deadline of the work a block is for, or null when it has none. */
export function deadlineOf(input: PlannerInput, taskId: string): Deadline | null {
  // `carry:prep:x#2` is more time for `prep:x`.
  const id = taskId.replace(/^(carry:)+/, '').replace(/#\d+$/, '');
  const made = (due: string, name: string): Deadline => ({ due, name, byMs: instantMs(due) - DUE_BUFFER_MIN * MIN_MS });
  if (id.startsWith('prep:')) {
    for (const course of input.courses) {
      const d = course.deliverables.find((x) => `prep:${x.id}` === id);
      if (d) return d.due ? made(d.due, `${course.code} ${d.title}`) : null;
    }
    return null;
  }
  if (id.startsWith('app:')) {
    const a = input.applications.find((x) => `app:${x.id}` === id);
    return a?.deadline ? made(a.deadline, applicationLabel(a)) : null;
  }
  if (!id.startsWith('upkeep:') && !id.startsWith('buffer:')) return null;
  const task = schedulerTasks(input).find((t) => t.id === id);
  return task ? { due: toIso(task.dueMs), name: task.title, byMs: task.dueMs } : null;
}

const zoned = (ms: number, zone: string) => DateTime.fromMillis(ms, { zone });
const clock = (ms: number, zone: string) => zoned(ms, zone).toFormat('h:mm a', { locale: 'en-US' }).replace(':00', '').toLowerCase();
export const spanWords = (startMs: number, endMs: number, zone: string) => `${clock(startMs, zone)} to ${clock(endMs, zone)}`;
export const dayWords = (ms: number, zone: string) => `${zoned(ms, zone).toFormat('ccc LLL d', { locale: 'en-US' })}, ${clock(ms, zone)}`;

/** Why `place` can't go on the calendar, in plain words, or null when it can. */
export function placementProblem(input: PlannerInput, schedule: ScheduleResult, place: Placement, now: ISODateTime): string | null {
  const zone = zoneOf(input);
  const span: Interval = { startMs: instantMs(place.start), endMs: instantMs(place.end) };
  const nowMs = instantMs(now);
  if (!(span.endMs > span.startMs)) return 'That doesn’t leave any time for it.';
  const sameStart = !!place.was && instantMs(place.was.start) === span.startMs;
  if (sameStart ? span.endMs <= nowMs : span.startMs < nowMs) return 'That time has already passed.';
  const first = localDateOf(place.start, zone);
  const last = localDateOf(toIso(span.endMs - 1), zone);
  if (first < input.semesterStart || last > input.semesterEnd) return 'That’s outside your semester.';
  const deadline = place.taskId ? deadlineOf(input, place.taskId) : null;
  if (deadline && span.endMs > deadline.byMs) {
    // Weekly work has no hand-in time, only the last day it counts for.
    if (deadline.byMs === instantMs(deadline.due)) return `${deadline.name} has to be done by ${zoned(deadline.byMs - 1, zone).toFormat('ccc LLL d', { locale: 'en-US' })}.`;
    return `${deadline.name} is due ${dayWords(instantMs(deadline.due), zone)}, so study for it has to end by ${dayWords(deadline.byMs, zone)}.`;
  }
  const there = busyNamed(input, first, last).filter((b) => overlaps(b, span) && !(place.sleepOk && b.sleep) && !(place.protectedOk && b.soft === 'protected') && !(place.freeOk && b.soft === 'free'));
  // Something with a name says more than "sleep".
  const hit = there.find((b) => !b.sleep) ?? there[0];
  if (hit?.soft === 'free') return 'You kept that time free of study.';
  if (hit) return hit.sleep ? SLEEP_PROBLEM : `${hit.what[0].toUpperCase()}${hit.what.slice(1)} is then, ${spanWords(hit.startMs, hit.endMs, zone)}.`;
  const other = schedule.blocks.find((b) => b.id !== place.blockId && overlaps({ startMs: instantMs(b.start), endMs: instantMs(b.end) }, span));
  if (other) return `${other.title} is already there, ${spanWords(instantMs(other.start), instantMs(other.end), zone)}.`;
  return null;
}

/** Only time the student set aside (sleep, protected, kept free) is in the way. */
export const onlyTheirs = (input: PlannerInput, schedule: ScheduleResult, place: Placement, now: ISODateTime) =>
  !!placementProblem(input, schedule, place, now) && !placementProblem(input, schedule, { ...place, sleepOk: true, protectedOk: true, freeOk: true }, now);

/** Nothing but sleep is in the way, so the student can say to use it anyway. */
export function onlySleep(input: PlannerInput, schedule: ScheduleResult, place: Placement, now: ISODateTime): boolean {
  return placementProblem(input, schedule, place, now) === SLEEP_PROBLEM && !placementProblem(input, schedule, { ...place, sleepOk: true }, now);
}

/**
 * For work with no waking time left before its deadline: a time that uses as little sleep as it can,
 * the closest of those to the one asked for. Offered to the student, never used without a yes.
 */
export function nearestInSleep(input: PlannerInput, schedule: ScheduleResult, place: Placement, now: ISODateTime): Span | null {
  const zone = zoneOf(input);
  const wanted = instantMs(place.start);
  const length = instantMs(place.end) - wanted;
  if (!(length > 0)) return null;
  const step = STEP_MIN * MIN_MS;
  const from = Math.ceil(instantMs(now) / step) * step;
  const deadline = place.taskId ? deadlineOf(input, place.taskId) : null;
  const until = Math.min(deadline?.byMs ?? Infinity, Math.max(from, wanted) + SEARCH_DAYS * 86_400_000);
  if (until - from < length) return null;
  const busy = busyNamed(input, localDateOf(toIso(from), zone), localDateOf(toIso(until), zone));
  const taken = [...busy.filter((b) => !b.sleep), ...schedule.blocks.filter((b) => b.id !== place.blockId).map((b) => ({ startMs: instantMs(b.start), endMs: instantMs(b.end) }))];
  const nights = busy.filter((b) => b.sleep);
  let best: { startMs: number; slept: number } | null = null;
  for (let startMs = from; startMs + length <= until; startMs += step) {
    const span = { startMs, endMs: startMs + length };
    if (taken.some((t) => overlaps(t, span))) continue;
    const slept = nights.reduce((sum, n) => sum + Math.max(0, Math.min(n.endMs, span.endMs) - Math.max(n.startMs, startMs)), 0);
    if (best && (slept > best.slept || (slept === best.slept && Math.abs(startMs - wanted) >= Math.abs(best.startMs - wanted)))) continue;
    if (!placementProblem(input, schedule, { ...place, start: toIso(startMs), end: toIso(span.endMs), sleepOk: true, was: undefined }, now)) best = { startMs, slept };
  }
  return best ? { start: toIso(best.startMs), end: toIso(best.startMs + length) } : null;
}

/**
 * The valid time closest to the one asked for, of the same length. Meals, travel and other daily life
 * are avoided when possible. `onDate` keeps it to one day.
 */
export function nearestFree(input: PlannerInput, schedule: ScheduleResult, place: Placement, now: ISODateTime, onDate?: string): Span | null {
  const zone = zoneOf(input);
  const wanted = instantMs(place.start);
  const length = instantMs(place.end) - wanted;
  if (!(length > 0)) return null;
  const nowMs = instantMs(now);
  const deadline = place.taskId ? deadlineOf(input, place.taskId) : null;
  const dayStart = onDate ? DateTime.fromISO(onDate, { zone }).startOf('day') : null;
  const from = Math.max(nowMs, dayStart ? dayStart.toMillis() : nowMs);
  let until = dayStart ? dayStart.plus({ days: 1 }).toMillis() : Math.max(nowMs, wanted) + SEARCH_DAYS * 86_400_000;
  if (deadline) until = Math.min(until, deadline.byMs);
  if (until - from < length) return null;
  const taken = schedule.blocks.filter((b) => b.id !== place.blockId).map((b) => ({ startMs: instantMs(b.start), endMs: instantMs(b.end) }));
  const need = Math.ceil(length / (STEP_MIN * MIN_MS));
  // Inside the study hours and around daily life first; then anywhere the rules allow.
  for (const realistic of [true, false]) {
    const cells = studySlots(input, from, until, STEP_MIN, realistic);
    let best: number | null = null;
    let run: number[] = [];
    for (const c of cells) {
      if (taken.some((t) => overlaps(t, c))) {
        run = [];
        continue;
      }
      if (run.length && c.startMs !== run[run.length - 1] + STEP_MIN * MIN_MS) run = [];
      run.push(c.startMs);
      if (run.length < need) continue;
      const startMs = run[run.length - need];
      const found = { start: toIso(startMs), end: toIso(startMs + length) };
      if ((best === null || Math.abs(startMs - wanted) < Math.abs(best - wanted)) && !placementProblem(input, schedule, { ...place, ...found, was: undefined }, now)) best = startMs;
    }
    if (best !== null) return { start: toIso(best), end: toIso(best + length) };
  }
  return null;
}
