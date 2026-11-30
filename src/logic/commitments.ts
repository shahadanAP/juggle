// Everything that holds a time (classes, shifts, events, exams and whatever the student adds), and
// what happens when two of them clash. Fixed rules, no AI: the same inputs always give the same
// answer, and nothing is given up until the student confirms it.
import type { ISODate, ISODateTime, PlannerInput } from '../types/index.js';
import type { Interval } from './busy.js';
import { classesInWeek } from './classes.js';
import { EXAM_SITTING_MIN } from './exams.js';
import { addDays, dayInWeek, instantAt, instantMs, localDateOf, mondayOf, occursInWeek, toIso, weekNumberOf, zoneOf } from './time.js';

export const ACTIVITY_CATEGORIES = ['work', 'social', 'family', 'health', 'exercise', 'club', 'errand', 'custom'] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

/** How firm something is: it has to happen, the student needs to, or they would like to. */
export type Firmness = 'must' | 'need' | 'optional';

/** Something the student added for this plan. */
export interface Activity {
  id: string;
  title: string;
  category: ActivityCategory;
  start: ISODateTime;
  end: ISODateTime;
  level: Firmness;
  /** Travel each way; 0 for something done online or from where they already are. */
  travelMin: number;
}

export type ItemKind = 'work' | 'class' | 'exam' | 'event' | 'added';
export type Level = Firmness | 'class';

export interface Item {
  id: string;
  kind: ItemKind;
  title: string;
  start: ISODateTime;
  end: ISODateTime;
  level: Level;
  travelMin: number;
  /** A shift can be cut short; anything else is attended whole or missed. */
  trimmable: boolean;
}

export interface Piece {
  start: ISODateTime;
  end: ISODateTime;
}

export type ClashAction = 'leave_early' | 'start_late' | 'step_out' | 'miss';
/** 'accept' takes the suggestion; 'swap' keeps the other thing instead. */
export type ClashChoice = 'accept' | 'swap';

export interface Clash {
  id: string; // the same for a pair whichever one wins
  keep: Item;
  give: Item;
  action: ClashAction;
  /** What is left of the thing that gives way. */
  left: Piece[];
  lostH: number;
  /** The student may choose the other one instead. Never for a must-do against something less firm. */
  canSwap: boolean;
  /** Both are just as firm, so which is suggested is only a guess. */
  tie: boolean;
  choice: ClashChoice | null;
}

export interface HeldItem extends Item {
  /** The time it still takes, after the confirmed choices. Empty when it is being missed. */
  held: Piece[];
}

export interface Resolution {
  items: HeldItem[];
  clashes: Clash[];
}

export const RANK: Record<Level, number> = { must: 4, need: 3, class: 2, optional: 1 };
/** A part of a shift shorter than this isn't worth going in for. */
export const MIN_PIECE_MIN = 60;
/** Getting to a class, when work has to be cut around it. */
const CLASS_TRAVEL_MIN = 30;
/** Something due within this long before a class starts is handed in at that class. */
const HAND_IN_MIN = 15;
const MIN_MS = 60_000;

const span = (p: Piece): Interval => ({ startMs: instantMs(p.start), endMs: instantMs(p.end) });
const piece = (s: Interval): Piece => ({ start: toIso(s.startMs), end: toIso(s.endMs) });
const touches = (a: Interval, b: Interval) => a.startMs < b.endMs && b.startMs < a.endMs;
const widen = (s: Interval, min: number): Interval => ({ startMs: s.startMs - min * MIN_MS, endMs: s.endMs + min * MIN_MS });
const hoursIn = (pieces: Piece[]) => pieces.reduce((sum, p) => sum + (instantMs(p.end) - instantMs(p.start)) / 3_600_000, 0);

function without(from: Interval[], cut: Interval): Interval[] {
  return from.flatMap((s) => {
    if (!touches(s, cut)) return [s];
    return [
      { startMs: s.startMs, endMs: cut.startMs },
      { startMs: cut.endMs, endMs: s.endMs },
    ].filter((part) => part.endMs - part.startMs >= MIN_PIECE_MIN * MIN_MS);
  });
}

/** Classes, shifts, events and exams between two moments, plus what the student added. */
/** Classes the student agreed to miss for something firmer, by item id (`class:<course>@<date>@<start>`). */
export type PlannerInputWithSkips = PlannerInput & { skippedClasses?: string[] };
export const skippedClasses = (input: PlannerInput): string[] => (input as PlannerInputWithSkips).skippedClasses ?? [];
export const classItemId = (courseId: string, date: ISODate, start: string) => `class:${courseId}@${date}@${start}`;

export function itemsBetween(input: PlannerInput, fromMs: number, untilMs: number, added: Activity[] = []): Item[] {
  const zone = zoneOf(input);
  const first = localDateOf(toIso(fromMs), zone);
  const last = localDateOf(toIso(untilMs), zone);
  const weeks: ISODate[] = [];
  for (let week = mondayOf(first); week <= last; week = addDays(week, 7)) weeks.push(week);
  const at = (date: ISODate, start: string, end: string): Piece => ({
    start: toIso(instantAt(date, start, zone)),
    end: toIso(instantAt(end < start ? addDays(date, 1) : date, end, zone)),
  });
  const scheduled = input.courses.flatMap((c) => c.deliverables.filter((d) => d.status === 'scheduled' && d.due).map((d) => ({ course: c, d })));

  const skipped = new Set(skippedClasses(input));
  const classes = weeks.flatMap((week) =>
    classesInWeek(input, week).filter((o) => !skipped.has(classItemId(o.course.id, o.date, o.slot.start))).map((o): Item => {
      const when = at(o.date, o.slot.start, o.slot.end);
      // A class where something is handed in or presented can't be given up.
      const due = scheduled.some(({ course, d }) => {
        const ms = instantMs(d.due as string);
        return course.id === o.course.id && ms >= instantMs(when.start) - HAND_IN_MIN * MIN_MS && ms < instantMs(when.end);
      });
      return { id: classItemId(o.course.id, o.date, o.slot.start), kind: 'class', title: `${o.course.code} class`, ...when, level: due ? 'must' : 'class', travelMin: CLASS_TRAVEL_MIN, trimmable: false };
    }),
  );
  const shift = (id: string, title: string, when: Piece): Item => ({ id, kind: 'work', title, ...when, level: 'need', travelMin: 0, trimmable: true });
  const listed = input.shifts.map((s) => shift(`shift:${s.id}`, s.jobLabel, { start: s.start, end: s.end }));
  const usual = weeks.flatMap((week) => {
    if (input.shifts.some((s) => s.confirmed && mondayOf(localDateOf(s.start, zone)) === week)) return [];
    const n = weekNumberOf(input, week);
    return input.shiftPatterns.flatMap((p, i) => (occursInWeek(p, n, week) ? [shift(`usual:${i}@${dayInWeek(week, p.day)}`, p.jobLabel, at(dayInWeek(week, p.day), p.start, p.end))] : []));
  });
  const events = input.oneOffEvents.map((e): Item => ({ id: `event:${e.id}`, kind: 'event', title: e.title, start: e.start, end: e.end, level: 'need', travelMin: 0, trimmable: false }));
  const exams = scheduled
    .filter(({ d }) => d.type === 'midterm' || d.type === 'final')
    .map(({ course, d }): Item => ({ id: `exam:${d.id}`, kind: 'exam', title: `${course.code} ${d.title}`, start: d.due as string, end: toIso(instantMs(d.due as string) + EXAM_SITTING_MIN * MIN_MS), level: 'must', travelMin: CLASS_TRAVEL_MIN, trimmable: false }));
  const mine = added.map((a): Item => ({ id: `added:${a.id}`, kind: a.category === 'work' ? 'work' : 'added', title: a.title, start: a.start, end: a.end, level: a.level, travelMin: a.travelMin, trimmable: a.category === 'work' }));

  const window = { startMs: fromMs, endMs: untilMs };
  return [...classes, ...listed, ...usual, ...events, ...exams, ...mine]
    .filter((i) => touches(span(i), window))
    .sort((a, b) => instantMs(a.start) - instantMs(b.start) || a.id.localeCompare(b.id));
}

const pairId = (a: Item, b: Item) => [a.id, b.id].sort().join('|');

/** The same work listed twice (a shift and the student saying it again): it is one thing, not a clash. */
const sameWork = (a: Item, b: Item) => a.kind === 'work' && b.kind === 'work' && a.start === b.start && a.end === b.end;

/**
 * Two things clash when their times overlap, or when there's no time to travel to one the student
 * added. Nobody can be in two places at once, so two pieces of work clash too: the firmer keeps its
 * time and the other is cut around it. Back-to-back work doesn't clash.
 */
function clashes(a: Item, b: Item): boolean {
  if (sameWork(a, b)) return false;
  if (a.kind === 'work' && b.kind === 'work') return touches(span(a), span(b));
  if (touches(span(a), span(b))) return true;
  return [[a, b], [b, a]].some(([x, y]) => x.id.startsWith('added:') && x.travelMin > 0 && touches(widen(span(x), x.travelMin), span(y)));
}

/**
 * Settles every clash. The firmer thing keeps its time; a shift is cut short around it (leaving room
 * to travel) and anything else is missed. A choice of 'swap' turns that pair around.
 */
export function resolveClashes(items: Item[], choices: Record<string, ClashChoice> = {}): Resolution {
  const rank = new Map(items.map((i) => [i.id, RANK[i.level]]));
  const pairs: [Item, Item][] = items.flatMap((a, i) => items.slice(i + 1).flatMap((b): [Item, Item][] => (clashes(a, b) ? [[a, b]] : [])));
  /**
   * The one the rules suggest keeping: the firmer. When both are just as firm, the one that can't be
   * cut short (so a shift is trimmed around a meeting rather than the meeting missed), else the first.
   */
  const suggested = (a: Item, b: Item) =>
    (RANK[b.level] - RANK[a.level] || Number(a.trimmable) - Number(b.trimmable) || instantMs(a.start) - instantMs(b.start) || a.id.localeCompare(b.id)) > 0 ? b : a;
  const mayKeep = (keep: Item, give: Item) => !(give.level === 'must' && keep.level !== 'must');
  for (const [a, b] of pairs) {
    if (choices[pairId(a, b)] !== 'swap') continue;
    const first = suggested(a, b);
    const other = first === a ? b : a;
    if (mayKeep(other, first)) rank.set(other.id, Math.max(rank.get(other.id)!, rank.get(first.id)! + 0.5));
  }

  // Firmest first (and what can't be cut before what can), so a thing only ever gives way to time that
  // is really being kept.
  const order = [...items].sort((a, b) => rank.get(b.id)! - rank.get(a.id)! || Number(a.trimmable) - Number(b.trimmable) || instantMs(a.start) - instantMs(b.start) || a.id.localeCompare(b.id));
  const planned = new Map<string, Interval[]>(); // what each keeps if every suggestion is taken
  const held = new Map<string, Interval[]>(); // what each keeps given only the confirmed ones
  const found: Clash[] = [];
  for (const item of order) {
    // Work already listed at exactly this time is kept once.
    if (order.slice(0, order.indexOf(item)).some((other) => sameWork(other, item))) {
      planned.set(item.id, []);
      held.set(item.id, []);
      continue;
    }
    let suggestion = [span(item)];
    let confirmed = [span(item)];
    for (const other of order.slice(0, order.indexOf(item))) {
      if (!pairs.some(([a, b]) => (a === item && b === other) || (b === item && a === other))) continue;
      const taken = planned.get(other.id)!.map((s) => widen(s, other.travelMin)).filter((s) => suggestion.some((mine) => touches(mine, s)));
      if (taken.length === 0) continue;
      const cut = (from: Interval[]) => (item.trimmable ? taken.reduce(without, from) : []);
      const alone = cut([span(item)]).map(piece);
      const id = pairId(item, other);
      const choice = choices[id] ?? null;
      const starts = alone[0]?.start === item.start;
      const ends = alone.at(-1)?.end === item.end;
      found.push({
        id,
        keep: other,
        give: item,
        action: alone.length === 0 ? 'miss' : starts && ends ? 'step_out' : starts ? 'leave_early' : 'start_late',
        left: alone,
        lostH: Math.round((hoursIn([item]) - hoursIn(alone)) * 4) / 4,
        canSwap: choice === 'swap' || mayKeep(item, other),
        tie: RANK[item.level] === RANK[other.level],
        choice,
      });
      suggestion = cut(suggestion);
      if (choice) confirmed = cut(confirmed);
    }
    planned.set(item.id, suggestion);
    held.set(item.id, confirmed);
  }
  return {
    items: items.map((i) => ({ ...i, held: held.get(i.id)!.map(piece) })),
    clashes: found.sort((a, b) => instantMs(a.give.start) - instantMs(b.give.start) || a.id.localeCompare(b.id)),
  };
}
