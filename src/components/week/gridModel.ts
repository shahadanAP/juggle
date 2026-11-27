// Where things go on the week timetable: the hours shown, runs of back-to-back blocks, each run's
// position, and the cascade for runs that overlap.
import { DateTime } from 'luxon';
import type { ISODate, ISODateTime } from '../../types';
import { CATEGORIES, categoryOf, type Category } from './category';
import type { WeekItem } from './weekModel';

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
  /** Cascade depth: 0 sits flush left, each later overlapping run is inset one step further. */
  depth: number;
}

/** Hours after local midnight of `date` (more than 24 for something ending the next day). */
export function hourOn(date: ISODate, value: string, tz: string): number {
  const midnight = DateTime.fromISO(date, { zone: tz });
  const at = DateTime.fromISO(value, { zone: tz });
  const days = Math.round(at.startOf('day').diff(midnight, 'days').days);
  return days * 24 + at.hour + at.minute / 60;
}

/** The hours the timetable covers: at least 8 am to 8 pm, wider when something falls outside. */
export function hourRange(days: { date: ISODate; items: WeekItem[] }[], tz: string): [number, number] {
  let first = 8;
  let last = 20;
  for (const day of days) {
    for (const item of day.items) {
      first = Math.min(first, Math.floor(hourOn(day.date, item.start, tz)));
      last = Math.max(last, Math.min(24, Math.ceil(hourOn(day.date, item.end, tz))));
    }
  }
  return [Math.max(0, first), last];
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
export function placeDay(items: WeekItem[], date: ISODate, tz: string, first: number, last: number): Placed[] {
  const spans = mergeRuns(items)
    .map((run) => {
      const start = Math.max(first, hourOn(date, run.start, tz));
      const end = Math.min(last, Math.max(start + 0.25, hourOn(date, run.end, tz)));
      return { run, start, end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Placed[] = [];
  let cluster: { p: Placed; end: number }[] = [];
  let clusterEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.p.lane + 1));
    for (const c of cluster) c.p.lanes = lanes;
    cluster = [];
  };
  for (const s of spans) {
    if (s.start >= clusterEnd) close();
    const active = cluster.filter((c) => c.end > s.start);
    let lane = 0;
    while (active.some((c) => c.p.lane === lane)) lane++;
    // Inset by how many earlier runs are still going (Google Calendar style).
    const depth = active.length;
    const p: Placed = { run: s.run, item: s.run.items[0], top: s.start - first, height: s.end - s.start, lane, lanes: 1, depth };
    placed.push(p);
    cluster.push({ p, end: s.end });
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  close();
  return placed;
}

/** Left offset and width (in %) of a cascaded box: inset 18% per step, never narrower than 55%. */
export function cascadeBox(depth: number): { left: number; width: number } {
  const left = Math.min(depth * 18, 45);
  return { left, width: 100 - left };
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
