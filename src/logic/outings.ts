// Where the student has to be in a week, and the travel that takes. Commitments close together form
// one outing; the weekly travel time the student gave is shared out over the trips that really happen.
import type { ISODate, PlannerInput } from '../types/index.js';
import type { Interval } from './busy.js';
import { classesInWeek } from './classes.js';
import { examSittings } from './exams.js';
import type { DayRules } from './rules.js';
import { addDays, dayInWeek, instantAt, instantMs, localDateOf, mondayOf, occursInWeek, toIso, weekBounds, weekNumberOf, zoneOf } from './time.js';

export type Place = 'campus' | 'work' | 'away';

export interface Visit extends Interval {
  place: Place;
}

export interface Outing extends Interval {
  visits: Visit[];
  committedMs: number;
}

const MIN_MS = 60_000;
/** Trip lengths are rounded to this, and are never longer than three hours. */
const TRIP_STEP_MIN = 5;
const MAX_TRIP_MIN = 180;

/** Classes, shifts, events and exams in one week that happen away from home, in time order. */
export function visitsIn(input: PlannerInput, week: ISODate): Visit[] {
  const zone = zoneOf(input);
  const n = weekNumberOf(input, week);
  const slot = (s: { day: Parameters<typeof dayInWeek>[1]; start: string; end: string }, place: Place): Visit => {
    const date = dayInWeek(week, s.day);
    const endDate = s.end < s.start ? addDays(date, 1) : date;
    return { place, startMs: instantAt(date, s.start, zone), endMs: instantAt(endDate, s.end, zone) };
  };
  // Classes that actually happen this week: none in breaks, on no-class days or when cancelled.
  const classes = classesInWeek(input, week).map((o) => o.slot);
  const thisWeek = (iso: string) => mondayOf(localDateOf(iso, zone)) === week;
  const listed = input.shifts.filter((s) => thisWeek(s.start));
  const usual = listed.some((s) => s.confirmed) ? [] : input.shiftPatterns;
  const { startMs, endMs } = weekBounds(week, zone);
  const dated = (start: number, end: number, place: Place) => ({ place, startMs: start, endMs: end });
  return [
    ...classes.filter((c) => occursInWeek(c, n, week)).map((c) => slot(c, 'campus')),
    ...usual.filter((p) => occursInWeek(p, n, week)).map((p) => slot(p, p.offCampus ? 'work' : 'campus')),
    ...listed.map((s) => dated(instantMs(s.start), instantMs(s.end), s.offCampus ? 'work' : 'campus')),
    ...input.oneOffEvents.filter((e) => thisWeek(e.start)).map((e) => dated(instantMs(e.start), instantMs(e.end), 'away')),
    ...examSittings(input).filter((x) => x.startMs >= startMs && x.startMs < endMs).map((x) => dated(x.startMs, x.endMs, 'campus')),
  ].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

/**
 * Visits grouped into outings: on the same day, with a gap too short to go home and come back. Classes
 * on the same day are always one outing: a student stays on campus between them (the library, a
 * study room), so there is one commute there and one home, not a trip around every class.
 */
function group(visits: Visit[], gapMs: number, zone: string): Outing[] {
  const outings: Outing[] = [];
  for (const v of visits) {
    const last = outings.at(-1);
    const sameDay = last && localDateOf(toIso(last.startMs), zone) === localDateOf(toIso(v.startMs), zone);
    const onCampus = !!last && v.place === 'campus' && last.visits.at(-1)!.place === 'campus';
    if (last && (v.startMs <= last.endMs || (sameDay && (onCampus || v.startMs - last.endMs <= gapMs)))) {
      last.committedMs += Math.max(0, v.endMs - Math.max(v.startMs, last.endMs));
      last.endMs = Math.max(last.endMs, v.endMs);
      last.visits.push(v);
    } else {
      outings.push({ startMs: v.startMs, endMs: v.endMs, committedMs: v.endMs - v.startMs, visits: [v] });
    }
  }
  return outings;
}

/** To the first place, between different places, and home again. */
const tripsIn = (outings: Outing[]) =>
  outings.reduce((sum, o) => sum + 2 + o.visits.filter((v, i) => i > 0 && v.place !== o.visits[i - 1].place).length, 0);

/** One week's outings and the length of a trip, from the student's weekly travel time. */
export function outingsIn(input: PlannerInput, week: ISODate, rules: DayRules): { outings: Outing[]; tripMs: number } {
  const zone = zoneOf(input);
  const visits = visitsIn(input, week);
  const weekly = input.profile.commuteH * 60;
  const lengthFor = (trips: number) =>
    trips === 0 || weekly <= 0 ? 0 : Math.min(MAX_TRIP_MIN, Math.ceil(weekly / trips / TRIP_STEP_MIN) * TRIP_STEP_MIN);
  const gapFor = (trip: number) => (2 * trip + rules.minHomeMin) * MIN_MS;
  // Trip length and grouping depend on each other: start from a trip each way for every visit, then settle.
  let trip = lengthFor(2 * visits.length);
  trip = lengthFor(tripsIn(group(visits, gapFor(trip), zone)));
  const outings = group(visits, gapFor(trip), zone);
  return { outings, tripMs: trip * MIN_MS };
}

