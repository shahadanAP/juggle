import { DateTime } from 'luxon';
import type { ISODate } from '../../types';
import type { WeekItem } from '../week/weekModel';

/** What the day's time goes to, in a fixed order (it is also the stacking and legend order). */
export const LOAD_KINDS = ['class', 'work', 'study', 'personal'] as const;
export type LoadKind = (typeof LOAD_KINDS)[number];

export function loadKind(item: WeekItem): LoadKind {
  if (item.kind === 'class') return 'class';
  if (item.kind === 'shift') return 'work';
  if (item.kind === 'block') return 'study';
  return 'personal';
}

export interface HourLoad {
  start: string; // UTC ISO start of the local hour
  end: string;
  minutes: Record<LoadKind, number>;
}

const empty = (): Record<LoadKind, number> => ({ class: 0, work: 0, study: 0, personal: 0 });

/**
 * Minutes booked in each local hour of a day, by kind, from 7 am to 11 pm (wider if something is
 * earlier or later, or if `now` is). An hour never holds more than 60 minutes, even if items overlap.
 */
export function hourlyLoad(items: WeekItem[], date: ISODate, tz: string, now?: string): HourLoad[] {
  const day = DateTime.fromISO(date, { zone: tz }).startOf('day');
  const hourOf = (iso: string) => DateTime.fromISO(iso, { zone: tz }).diff(day, 'hours').hours;
  const present = now ? [Math.floor(hourOf(now))] : [];
  const first = Math.min(7, ...present, ...items.map((i) => Math.floor(hourOf(i.start))));
  const last = Math.max(23, ...present.map((h) => h + 1), ...items.map((i) => Math.ceil(hourOf(i.end))));
  const hours: HourLoad[] = [];
  for (let h = Math.max(0, first); h < Math.min(24, last); h++) {
    const s = day.plus({ hours: h }).toMillis();
    const e = s + 3_600_000;
    const minutes = empty();
    let left = 60;
    for (const item of items) {
      const overlap = (Math.min(e, Date.parse(item.end)) - Math.max(s, Date.parse(item.start))) / 60_000;
      const take = Math.min(left, Math.max(0, Math.round(overlap)));
      minutes[loadKind(item)] += take;
      left -= take;
    }
    hours.push({ start: new Date(s).toISOString(), end: new Date(e).toISOString(), minutes });
  }
  return hours;
}

/** Hours booked per kind across the day. */
export function loadTotals(hours: HourLoad[]): Record<LoadKind, number> {
  const totals = empty();
  for (const h of hours) for (const k of LOAD_KINDS) totals[k] += h.minutes[k] / 60;
  return totals;
}

/** One stretch of the day spent on one thing: what a bar graph tag names. */
export interface DaySpan {
  key: string;
  kind: LoadKind;
  name: string; // short, for the tag
  title: string; // in full, for the tooltip
  start: string;
  end: string;
}

/** Today's items as named stretches, earliest first. Back-to-back sittings of one thing are joined. */
export function daySpans(items: WeekItem[], nameOf: (item: WeekItem) => string): DaySpan[] {
  const spans: DaySpan[] = [];
  for (const item of [...items].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const kind = loadKind(item);
    const before = spans.find((s) => s.kind === kind && s.title === item.title && Date.parse(s.end) >= Date.parse(item.start));
    if (before) before.end = Date.parse(item.end) > Date.parse(before.end) ? item.end : before.end;
    else spans.push({ key: item.id, kind, name: nameOf(item), title: item.title, start: item.start, end: item.end });
  }
  return spans;
}

const LONG_GAP_MS = 3 * 3_600_000;

/** Stretches of at least three hours with nothing booked, between `from` and `to` (epoch milliseconds). */
export function freeGaps(items: WeekItem[], from: number, to: number): { from: number; to: number }[] {
  const gaps: { from: number; to: number }[] = [];
  let free = from;
  for (const item of [...items].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const start = Math.min(to, Date.parse(item.start));
    if (start - free >= LONG_GAP_MS) gaps.push({ from: free, to: start });
    free = Math.max(free, Date.parse(item.end));
  }
  if (to - free >= LONG_GAP_MS) gaps.push({ from: free, to });
  return gaps;
}
