// Where things go on the week timetable: the hours shown, runs of back-to-back blocks, each run's
// position, and the cascade for runs that overlap.
import { DateTime } from 'luxon';
import type { ISODate, ISODateTime } from '../../types';
import { CATEGORIES, categoryOf, type Category } from './category';
import type { WeekItem } from './weekModel';

/** The item a drawn piece stands for. */
export const wholeOf = (items: WeekItem[], item: WeekItem) => items.find((i) => i.id === item.id.split('~')[0]) ?? item;

/**
 * Protected time as it is drawn: only the parts no shift or plan of the student's has taken, so the
 * calendar never shows them in two places at once. Pieces keep their item's id (`id~2` for a second).
 */
export function clipProtected(items: WeekItem[]): WeekItem[] {
  const taken = items.filter((i) => i.kind === 'shift' || i.kind === 'event').map((i) => [Date.parse(i.start), Date.parse(i.end)] as const);
  return items.flatMap((item): WeekItem[] => {
    if (item.kind !== 'protected') return [item];
    let pieces: [number, number][] = [[Date.parse(item.start), Date.parse(item.end)]];
    for (const [from, to] of taken) {
      pieces = pieces.flatMap(([a, b]): [number, number][] => {
        if (to <= a || from >= b) return [[a, b]];
        const left: [number, number][] = [];
        if (from > a) left.push([a, from]);
        if (to < b) left.push([to, b]);
        return left;
      });
    }
    if (pieces.length === 1 && pieces[0][0] === Date.parse(item.start) && pieces[0][1] === Date.parse(item.end)) return [item];
    // Slivers under a quarter hour aren't worth a box.
    return pieces.filter(([a, b]) => b - a >= 15 * 60_000).map(([a, b], i) => ({ ...item, id: i ? `${item.id}~${i + 1}` : item.id, start: new Date(a).toISOString(), end: new Date(b).toISOString() }));
  });
}

/** One box on a timetable: a single item, or back-to-back blocks of one task merged together. */
export interface Run {
  key: string;
  items: WeekItem[];
  start: ISODateTime;
  end: ISODateTime;
}

export interface Placed {
  run: Run;
  item: WeekItem; // the run's first item
  top: number; // hours after the first hour shown
  height: number; // hours
  lane: number;
  lanes: number; // side-by-side lanes this stretch needs (for small previews)
  /** Cascade depth: 0 sits flush left; a run that starts well after another is inset a step. */
  depth: number;
  /** Side-by-side column within its group of near-simultaneous runs, and how many columns the group has. */
  col: number;
  cols: number;
}

/** Runs starting this close together sit side by side, not cascaded (hours). */
const SIDE_BY_SIDE_START = 0.75;
/** …as do runs that overlap more than this share of the shorter one. */
const SIDE_BY_SIDE_OVERLAP = 0.5;

/** Hours after local midnight of `date` (more than 24 for something ending the next day). */
export function hourOn(date: ISODate, value: string, tz: string): number {
  const midnight = DateTime.fromISO(date, { zone: tz });
  const at = DateTime.fromISO(value, { zone: tz });
  const days = Math.round(at.startOf('day').diff(midnight, 'days').days);
  return days * 24 + at.hour + at.minute / 60;
}

/** The fewest hours drawn, so a quiet week's blocks don't become huge. */
const MIN_HOURS = 10;

/**
 * The hours the timetable covers: from the first thing in the week to the last (at least ten hours),
 * so every hour shown earns its space and the week fits the screen.
 */
export function hourRange(days: { date: ISODate; items: WeekItem[] }[], tz: string, now?: ISODateTime): [number, number] {
  let first = 24;
  let last = 0;
  for (const day of days) {
    for (const item of day.items) {
      first = Math.min(first, Math.floor(hourOn(day.date, item.start, tz)));
      last = Math.max(last, Math.min(24, Math.ceil(hourOn(day.date, item.end, tz))));
    }
  }
  if (first >= last) [first, last] = [9, 17];
  // Keep the current-time marker on screen even when the last scheduled item ended earlier today.
  // The marker and the live-task highlight are useful in a quiet evening too.
  if (now) {
    const current = DateTime.fromISO(now, { zone: tz });
    const currentDate = current.toISODate();
    if (current.isValid && days.some((day) => day.date === currentDate)) {
      const currentHour = hourOn(currentDate as ISODate, now, tz);
      first = Math.min(first, Math.floor(currentHour));
      last = Math.max(last, Math.min(24, Math.floor(currentHour) + 1));
    }
  }
  // Pad later first, then earlier when the day is already near midnight.
  last = Math.max(last, Math.min(24, first + MIN_HOURS));
  return [Math.max(0, Math.min(first, last - MIN_HOURS)), last];
}

const MINUTE = 60_000;
const ms = (value: string) => Date.parse(value);

/**
 * Merges back-to-back plan blocks of the same task (at most `maxGapMin` apart, with nothing else
 * in between) into one run, so three "Midterm prep" blocks read as one stretch of work. Every other
 * item is a run of its own. Display only: each block keeps its own id, tap target and pin.
 * Shared by the week grid, Today and Home.
 */
export function mergeRuns(items: WeekItem[], maxGapMin = 30): Run[] {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  const runs: Run[] = [];
  const sameTask = (a: WeekItem, b: WeekItem) =>
    a.kind === 'block' && b.kind === 'block' && a.block.taskId === b.block.taskId && a.block.kind === b.block.kind;
  for (const item of sorted) {
    const at = ms(item.start);
    const run = runs.find((r) => {
      const end = ms(r.end);
      if (!sameTask(r.items[r.items.length - 1], item) || at < end || at - end > maxGapMin * MINUTE) return false;
      // Anything else in the gap, or across the join, keeps them apart.
      return !sorted.some((o) => o !== item && !r.items.includes(o) && ms(o.start) < Math.max(at, end + 1) && ms(o.end) > end);
    });
    if (run) {
      run.items.push(item);
      if (item.end > run.end) run.end = item.end;
    } else {
      runs.push({ key: item.id, items: [item], start: item.start, end: item.end });
    }
  }
  return runs;
}

/** Hours of work in a run (its items only, not the gaps between them). */
export function runHours(run: Run): number {
  return run.items.reduce((sum, i) => sum + hours(i), 0);
}

/** A length without decimals: "45 min", "2 h", "2 h 45 min" (to the nearest 5 minutes). */
export function durationText(hours: number): string {
  const mins = Math.round((hours * 60) / 5) * 5;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Positions one day's items, merged into runs. Overlaps cascade like a desktop calendar: a later
 * overlapping run is inset one step per earlier run still going (see `cascadeBox`).
 */
export function placeDay(items: WeekItem[], date: ISODate, tz: string, first: number, last: number, merge = true): Placed[] {
  // Rearrange mode passes merge = false: every block is its own card, so each can be dragged and resized.
  const runs = merge ? mergeRuns(items) : items.map((i) => ({ key: i.id, items: [i], start: i.start, end: i.end }));
  const spans = runs
    .map((run) => {
      const start = Math.max(first, hourOn(date, run.start, tz));
      const end = Math.min(last, Math.max(start + 0.25, hourOn(date, run.end, tz)));
      return { run, start, end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  type Group = { cols: number; members: Placed[] };
  const placed: Placed[] = [];
  let cluster: { p: Placed; start: number; end: number; group: Group }[] = [];
  let clusterEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.p.lane + 1));
    for (const c of cluster) {
      c.p.lanes = lanes;
      c.p.cols = c.group.cols;
    }
    cluster = [];
  };
  for (const s of spans) {
    if (s.start >= clusterEnd) close();
    const active = cluster.filter((c) => c.end > s.start);
    let lane = 0;
    while (active.some((c) => c.p.lane === lane)) lane++;
    // Google Calendar's rule: near-simultaneous or mostly-overlapping runs share the width side by
    // side; a run that starts well into another is cascaded on top of it instead.
    const together = active.find((c) => {
      const overlap = Math.min(c.end, s.end) - s.start;
      return s.start - c.start <= SIDE_BY_SIDE_START || overlap > SIDE_BY_SIDE_OVERLAP * Math.min(c.end - c.start, s.end - s.start);
    });
    const p: Placed = { run: s.run, item: s.run.items[0], top: s.start - first, height: s.end - s.start, lane, lanes: 1, depth: 0, col: 0, cols: 1 };
    let group: Group;
    if (together) {
      group = together.group;
      p.depth = together.p.depth;
      const taken = new Set(active.filter((c) => c.group === group).map((c) => c.p.col));
      while (taken.has(p.col)) p.col++;
      group.cols = Math.max(group.cols, p.col + 1);
    } else {
      group = { cols: 1, members: [] };
      p.depth = active.length ? Math.max(...active.map((c) => c.p.depth)) + 1 : 0;
    }
    group.members.push(p);
    placed.push(p);
    cluster.push({ p, start: s.start, end: s.end, group });
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  close();
  return placed;
}

/** Narrowest a side-by-side column may get (% of the day's width). */
const MIN_COL = 40;

/**
 * Left offset and width (in %) of a box: inset 18% per cascade step (at most 45%), then the rest
 * shared by its side-by-side columns, never narrower than 40% (columns overlap a little instead).
 */
export function cascadeBox(depth: number, col = 0, cols = 1): { left: number; width: number } {
  const inset = Math.min(depth * 18, 45);
  const room = 100 - inset;
  const width = Math.max(room / cols, Math.min(MIN_COL, room));
  const step = cols > 1 ? (room - width) / (cols - 1) : 0;
  return { left: inset + col * step, width };
}

const hours = (item: WeekItem) => (ms(item.end) - ms(item.start)) / 3_600_000;

/** Hours per category, for one day or a whole week. */
export function categoryHours(items: WeekItem[]): Record<Category, number> {
  const totals = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const item of items) totals[categoryOf(item)] += hours(item);
  return totals;
}

/** Booked hours that ask something of the student: everything except protected personal time. */
export function busyHours(items: WeekItem[]): number {
  return items.reduce((sum, i) => (i.kind === 'protected' ? sum : sum + hours(i)), 0);
}
