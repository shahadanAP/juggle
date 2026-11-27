// Where things go on the week timetable: the hours shown, each item's position, and side-by-side
// lanes for items that overlap.
import { DateTime } from 'luxon';
import type { ISODate } from '../../types';
import { CATEGORIES, categoryOf, type Category } from './category';
import type { WeekItem } from './weekModel';

export interface Placed {
  item: WeekItem;
  top: number; // hours after the first hour shown
  height: number; // hours
  lane: number;
  lanes: number; // how many share this stretch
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

/** Positions one day's items. Items that overlap share the width in lanes. */
export function placeDay(items: WeekItem[], date: ISODate, tz: string, first: number, last: number): Placed[] {
  const spans = items
    .map((item) => {
      const start = Math.max(first, hourOn(date, item.start, tz));
      const end = Math.min(last, Math.max(start + 0.25, hourOn(date, item.end, tz)));
      return { item, start, end };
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
    let lane = 0;
    while (cluster.some((c) => c.p.lane === lane && c.end > s.start)) lane++;
    const p: Placed = { item: s.item, top: s.start - first, height: s.end - s.start, lane, lanes: 1 };
    placed.push(p);
    cluster.push({ p, end: s.end });
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  close();
  return placed;
}

const hours = (item: WeekItem) => (Date.parse(item.end) - Date.parse(item.start)) / 3_600_000;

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
