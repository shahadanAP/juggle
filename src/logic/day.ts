// The student's day as it is really lived: travel, rest after long outings, getting ready, meals,
// winding down, chores and free time. All of it is worked out from their own commitments and profile,
// and the scheduler keeps study out of it. Nothing here is saved; it is the same every time.
import type { ISODate, PlannerInput } from '../types/index.js';
import { busyTimes, type Interval } from './busy.js';
import { gapsIn, lengthOf } from './free.js';
import { extraWindowMs, protectedIn } from './limits.js';
import { outingsIn, type Outing } from './outings.js';
import { rulesOf, type DayRules } from './rules.js';
import { changesIn, roomOf } from './settings.js';
import { addDays, dayInWeek, instantAt, mondayOf, occursInWeek, weekNumberOf, zoneOf } from './time.js';

export type LifeKind = 'travel' | 'rest' | 'getting_ready' | 'meal' | 'wind_down' | 'chores' | 'free';

export interface LifeBlock extends Interval {
  kind: LifeKind;
  label: string;
}

const MIN = 60_000;
const STEP = 15 * MIN;
const MIN_BLOCK = 30 * MIN;
/** Free time is kept in stretches no longer than this, so one day doesn't take it all. */
const MAX_FREE_BLOCK = 180 * MIN;
const MAX_CHORE_BLOCK = 90 * MIN;

interface Day {
  date: ISODate;
  awake: Interval;
}

/** From waking to going to sleep (a bedtime at or after midnight belongs to the same day). */
function daysOf(input: PlannerInput, week: ISODate): Day[] {
  const zone = zoneOf(input);
  const { sleepStart, sleepEnd } = input.profile;
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    const bed = sleepStart > sleepEnd ? date : addDays(date, 1);
    return { date, awake: { startMs: instantAt(date, sleepEnd, zone), endMs: instantAt(bed, sleepStart, zone) } };
  });
}

/** Travel to, between and from the places of an outing, then rest if it was a long one. */
function around(outing: Outing, tripMs: number, rules: DayRules): LifeBlock[] {
  const travel = (startMs: number, endMs: number): LifeBlock[] => (endMs > startMs ? [{ kind: 'travel', label: 'Travel', startMs, endMs }] : []);
  const between = outing.visits.flatMap((v, i) => {
    const prev = outing.visits[i - 1];
    return prev && prev.place !== v.place ? travel(Math.max(prev.endMs, v.startMs - tripMs), v.startMs) : [];
  });
  const home = outing.endMs + tripMs;
  const extraH = outing.committedMs / 3_600_000 - rules.recoveryAfterH;
  const rest = Math.min(rules.recoveryMaxMin, Math.max(0, extraH) * rules.recoveryMinPerH) * MIN;
  const restMs = Math.round(rest / STEP) * STEP;
  return [
    ...travel(outing.startMs - tripMs, outing.startMs),
    ...between,
    ...travel(outing.endMs, home),
    ...(restMs > 0 ? [{ kind: 'rest' as const, label: 'Rest', startMs: home, endMs: home + restMs }] : []),
  ];
}

/**
 * Each meal inside its window, next to something already there when possible (so the day's open
 * time stays in useful pieces), as near the middle of the window as that allows. None if it's full.
 */
function meals(day: Day, dayMs: number, taken: Interval[], rules: DayRules): LifeBlock[] {
  const out: LifeBlock[] = [];
  for (const meal of rules.meals) {
    const length = Math.round((dayMs * meal.share) / STEP) * STEP;
    if (length <= 0) continue;
    const from = day.awake.startMs + meal.fromH * 3_600_000;
    const window = { startMs: from, endMs: Math.min(day.awake.endMs, day.awake.startMs + meal.toH * 3_600_000) };
    const ideal = (window.startMs + window.endMs - length) / 2;
    const places = gapsIn(window, [...taken, ...out])
      .filter((g) => g.endMs - g.startMs >= length)
      .flatMap((g) => {
        // Against either end of the gap; only an end that is a real edge, not the window's own.
        const edges = [...(g.startMs > window.startMs ? [g.startMs] : []), ...(g.endMs < window.endMs ? [g.endMs - length] : [])];
        return edges.length > 0 ? edges.map((at) => ({ at, loose: 0 })) : [{ at: Math.min(Math.max(ideal, g.startMs), g.endMs - length), loose: 1 }];
      })
      .sort((a, b) => a.loose - b.loose || Math.abs(a.at - ideal) - Math.abs(b.at - ideal) || a.at - b.at);
    if (places.length > 0) out.push({ kind: 'meal', label: meal.name, startMs: places[0].at, endMs: places[0].at + length });
  }
  return out;
}

/**
 * Shares `totalMs` over the week in blocks, each time on the day with the most open time left, so
 * busy days get less. `late` takes the end of the day (free time); otherwise the start of a gap.
 * Time in `keep` (the student's study hours) is used only when there is nowhere else.
 */
function spread(days: Day[], taken: LifeBlock[], blockedBy: Interval[], totalMs: number, kind: 'chores' | 'free', maxBlock: number, late: boolean, keep: Interval[] = []): void {
  const label = kind === 'free' ? 'Free time' : 'Chores';
  let left = Math.round(totalMs / STEP) * STEP;
  while (left >= STEP) {
    const fitting = (day: Day, more: Interval[]) => gapsIn(day.awake, [...blockedBy, ...taken, ...more]).filter((g) => g.endMs - g.startMs >= Math.min(MIN_BLOCK, left));
    const outside = days.map((day) => ({ day, gaps: fitting(day, keep) }));
    const open = outside.some((o) => o.gaps.length > 0) ? outside : days.map((day) => ({ day, gaps: fitting(day, []) }));
    const already = (day: Day) => lengthOf(taken.filter((b) => b.kind === kind && b.startMs >= day.awake.startMs && b.startMs < day.awake.endMs));
    const best = open.filter((o) => o.gaps.length > 0).sort((a, b) => lengthOf(b.gaps) - already(b.day) - (lengthOf(a.gaps) - already(a.day)) || a.day.date.localeCompare(b.day.date))[0];
    if (!best) return;
    const longest = [...best.gaps].sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs) || a.startMs - b.startMs)[0];
    const gap = late ? best.gaps[best.gaps.length - 1] : longest;
    const length = Math.min(left, maxBlock, gap.endMs - gap.startMs);
    const startMs = late ? gap.endMs - length : gap.startMs;
    taken.push({ kind, label, startMs, endMs: startMs + length });
    left -= length;
  }
}

/**
 * Weeks already worked out. A week depends only on the plan data and that week's applied changes,
 * so trying many sets of changes doesn't work the other weeks out again. A planner input is never
 * changed in place; remembering changes nothing but the time it takes.
 */
const known = new Map<string, LifeBlock[]>();
const described = new WeakMap<PlannerInput, string>();

function describe(input: PlannerInput): string {
  let text = described.get(input);
  if (text === undefined) described.set(input, (text = JSON.stringify({ ...input, room: { ...roomOf(input), changes: undefined } })));
  return text;
}

/** Everything in one week's life besides commitments, sleep and study, in time order. */
export function lifeBlocks(input: PlannerInput, week: ISODate): LifeBlock[] {
  const monday = mondayOf(week);
  const key = `${monday}|${JSON.stringify(changesIn(input, monday))}|${describe(input)}`;
  let blocks = known.get(key);
  if (!blocks) {
    if (known.size > 2000) known.clear();
    known.set(key, (blocks = buildWeek(input, monday)));
  }
  return blocks;
}

function buildWeek(input: PlannerInput, monday: ISODate): LifeBlock[] {
  const rules = rulesOf(input);
  const days = daysOf(input, monday);
  const fixed = busyTimes(input, monday, addDays(monday, 6));
  const { outings, tripMs } = outingsIn(input, monday, rules);
  const blocks: LifeBlock[] = outings.flatMap((o) => around(o, tripMs, rules));

  const living = (input.profile.livingTimeH * 60 * MIN) / 7;
  const mealMs = living * rules.mealPortion;
  for (const day of days) {
    const ready = rules.wakeUpMin * MIN;
    if (ready > 0) blocks.push({ kind: 'getting_ready', label: 'Getting ready', startMs: day.awake.startMs, endMs: day.awake.startMs + ready });
    const wind = rules.windDownMin * MIN;
    if (wind > 0) blocks.push({ kind: 'wind_down', label: 'Wind down', startMs: day.awake.endMs - wind, endMs: day.awake.endMs });
    blocks.push(...meals(day, mealMs, [...fixed, ...blocks], rules));
  }
  const share = changesIn(input, monday).reduce((least, c) => (c.type === 'less_free' ? Math.min(least, c.share) : least), 1);
  spread(days, blocks, fixed, input.profile.socialReserveH * 60 * MIN * share, 'free', MAX_FREE_BLOCK, true);
  const chores = Math.max(0, living - mealMs - rules.wakeUpMin * MIN) * 7;
  const zone = zoneOf(input);
  const { preferredStudyStart: from, preferredStudyEnd: to } = input.profile;
  // Chores keep clear of the study hours, including any extra the student asked for that week.
  const studyHours = days.map(({ date }) => ({
    startMs: instantAt(date, from, zone) - extraWindowMs(input, date),
    endMs: instantAt(to > from ? date : addDays(date, 1), to > from ? to : '00:00', zone) + extraWindowMs(input, date),
  }));
  spread(days, blocks, fixed, chores, 'chores', MAX_CHORE_BLOCK, false, studyHours);
  return blocks.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
}

const clearAround = (span: Interval, clearMs: number): Interval[] => [
  { startMs: span.startMs - clearMs, endMs: span.startMs },
  { startMs: span.endMs, endMs: span.endMs + clearMs },
];

/** Protected time in one week as instants. */
function protectedSpans(input: PlannerInput, week: ISODate): Interval[] {
  const zone = zoneOf(input);
  return protectedIn(input, week)
    .filter((p) => occursInWeek(p, weekNumberOf(input, week), week))
    .map((p) => {
      const date = dayInWeek(week, p.day);
      return { startMs: instantAt(date, p.start, zone), endMs: instantAt(p.end < p.start ? addDays(date, 1) : date, p.end, zone) };
    });
}

/**
 * Time study must keep out of between two dates: the life blocks, plus clear time before leaving,
 * after getting home and either side of every commitment.
 */
export function lifeBusy(input: PlannerInput, fromDate: ISODate, toDate: ISODate): Interval[] {
  const rules = rulesOf(input);
  const clear = rules.changeoverMin * MIN;
  const busy: Interval[] = [];
  for (let week = mondayOf(fromDate); week <= toDate; week = addDays(week, 7)) {
    const { outings, tripMs } = outingsIn(input, week, rules);
    busy.push(...lifeBlocks(input, week));
    for (const o of outings) {
      busy.push(...clearAround({ startMs: o.startMs - tripMs, endMs: o.endMs + tripMs }, clear));
      busy.push(...o.visits.flatMap((v) => clearAround(v, clear)));
    }
    busy.push(...protectedSpans(input, week).flatMap((p) => clearAround(p, clear)));
  }
  return busy.filter((b) => b.endMs > b.startMs);
}
