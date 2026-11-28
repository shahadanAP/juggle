// Free times that can be shared, and the times a group has in common. A share holds only WHEN someone
// is free (to the nearest 15 minutes, daytime only), never what they are busy with, so it can go to
// classmates or a group chat. Nothing is stored or sent by Juggle: a share travels as a text code or a PDF.
import type { ISODate, PlannerInput } from '../types/index.js';
import { busyTimes, mergeBusy, type Interval } from './busy.js';
import { gapsIn } from './free.js';
import { addDays, instantAt, mondayOf, zoneOf } from './time.js';

/** Minutes after midnight, local, as [start, end]. */
export type Window = [number, number];

export interface FreeShare {
  v: 1;
  name: string;
  tz: string;
  /** Each of the seven days from `weekStart`, in order, with the windows when this person is free. */
  weekStart: ISODate;
  days: Window[][];
}

export interface ShareOptions {
  fromMin?: number; // earliest time worth meeting
  toMin?: number; // latest
  minMin?: number; // shortest stretch worth listing
}

const STEP = 15;
const MIN = 60_000;
const CODE_PREFIX = 'JGL1.';

/** When `input` is free to meet over the week from `weekStart`: daytime gaps outside classes, shifts and protected time. */
export function freeShare(input: PlannerInput, weekStart: ISODate, name: string, opts: ShareOptions = {}): FreeShare {
  const { fromMin = 8 * 60, toMin = 22 * 60, minMin = 60 } = opts;
  const zone = zoneOf(input);
  const monday = mondayOf(weekStart);
  const busy = mergeBusy(busyTimes(input, monday, addDays(monday, 6)));
  const days = Array.from({ length: 7 }, (_, i): Window[] => {
    const date = addDays(monday, i);
    const midnight = instantAt(date, '00:00', zone);
    const day: Interval = { startMs: midnight + fromMin * MIN, endMs: midnight + toMin * MIN };
    return gapsIn(day, busy)
      .map((g): Window => [Math.ceil((g.startMs - midnight) / MIN / STEP) * STEP, Math.floor((g.endMs - midnight) / MIN / STEP) * STEP])
      .filter(([s, e]) => e - s >= minMin);
  });
  return { v: 1, name: name.trim().slice(0, 40) || 'Me', tz: zone, weekStart: monday, days };
}

const toBase64Url = (text: string) => btoa(unescape(encodeURIComponent(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (code: string) => decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/'))));

/** A share as one line of text to paste into a chat. */
export function shareCode(share: FreeShare): string {
  return CODE_PREFIX + toBase64Url(JSON.stringify([share.name, share.tz, share.weekStart, share.days]));
}

const isWindow = (w: unknown): w is Window => Array.isArray(w) && w.length === 2 && w.every((n) => Number.isInteger(n) && n >= 0 && n <= 1440) && w[0] < w[1];

/** The share in a pasted code, or null when it isn't one (or has been mangled on the way). */
export function readShareCode(text: string): FreeShare | null {
  const code = text.trim().split(/\s+/).find((t) => t.startsWith(CODE_PREFIX));
  if (!code) return null;
  try {
    const [name, tz, weekStart, days] = JSON.parse(fromBase64Url(code.slice(CODE_PREFIX.length))) as [unknown, unknown, unknown, unknown];
    if (typeof name !== 'string' || typeof tz !== 'string' || typeof weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return null;
    if (!Array.isArray(days) || days.length !== 7 || !days.every((d) => Array.isArray(d) && d.length <= 12 && d.every(isWindow))) return null;
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }); // throws on an unknown zone
    return { v: 1, name: name.slice(0, 40) || 'Friend', tz, weekStart, days: days as Window[][] };
  } catch {
    return null;
  }
}

/** Every share's free time as absolute intervals, so people in different time zones line up. */
function intervalsOf(share: FreeShare): Interval[] {
  return share.days.flatMap((windows, i) => {
    const date = addDays(share.weekStart, i);
    const midnight = instantAt(date, '00:00', share.tz);
    return windows.map(([s, e]): Interval => ({ startMs: midnight + s * MIN, endMs: midnight + e * MIN }));
  });
}

function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a) for (const y of b) {
    const startMs = Math.max(x.startMs, y.startMs);
    const endMs = Math.min(x.endMs, y.endMs);
    if (endMs > startMs) out.push({ startMs, endMs });
  }
  return out.sort((p, q) => p.startMs - q.startMs);
}

export interface Meeting extends Interval {
  hours: number;
}

/**
 * The times everyone is free for at least `minMin` minutes, longest first (ties soonest first).
 * Shares for different weeks simply have nothing in common.
 */
export function commonTimes(shares: FreeShare[], minMin = 60): Meeting[] {
  if (shares.length === 0) return [];
  const common = shares.map(intervalsOf).reduce(intersect);
  return common
    .filter((c) => c.endMs - c.startMs >= minMin * MIN)
    .map((c) => ({ ...c, hours: (c.endMs - c.startMs) / 3_600_000 }))
    .sort((a, b) => b.hours - a.hours || a.startMs - b.startMs);
}

/** Whole free hours of one day (the hour each starts at, 0 to 23) as windows, joining hours that touch. */
export function windowsFromHours(hours: number[]): Window[] {
  const sorted = [...new Set(hours)].filter((h) => Number.isInteger(h) && h >= 0 && h < 24).sort((a, b) => a - b);
  const out: Window[] = [];
  for (const h of sorted) {
    const last = out[out.length - 1];
    if (last && last[1] === h * 60) last[1] = (h + 1) * 60;
    else out.push([h * 60, (h + 1) * 60]);
  }
  return out;
}

/** Someone who doesn't use Juggle: their free hours for each of the seven days, as told to us. */
export function manualShare(name: string, tz: string, weekStart: ISODate, freeHours: number[][]): FreeShare {
  return { v: 1, name: name.trim().slice(0, 40) || 'Teammate', tz, weekStart: mondayOf(weekStart), days: Array.from({ length: 7 }, (_, i) => windowsFromHours(freeHours[i] ?? [])) };
}
