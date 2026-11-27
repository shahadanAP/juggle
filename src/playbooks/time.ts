// Small shared helpers for src/playbooks. Pure: no clock, no randomness.
import { DateTime } from 'luxon';
import type { HHMM, ISODateTime, PlannerInput, Weekday, WeeklySlot } from '../types/index.js';

export const DEFAULT_TZ = 'America/Edmonton';

export const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const DAY_NAME: Record<Weekday, string> = {
  MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun',
};

export const MIN_PER_WEEK = 7 * 24 * 60;

export function tzOf(input: Pick<PlannerInput, 'profile'>): string {
  return input.profile?.timezone || DEFAULT_TZ;
}

export function dayName(day: Weekday): string {
  return DAY_NAME[day];
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** '26', '26.5' — no trailing '.0'. */
export function fmtHours(n: number): string {
  return String(round1(n));
}

/** 'HH:MM' → minutes after midnight, or null when malformed. */
export function hhmmToMin(t: HHMM): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

/** Length of a daily span in hours, wrapping past midnight (e.g. 23:00–07:00 = 8). */
export function spanHours(start: HHMM, end: HHMM): number {
  const s = hhmmToMin(start);
  const e = hhmmToMin(end);
  if (s === null || e === null) return 0;
  const diff = e - s;
  return (diff <= 0 ? diff + 24 * 60 : diff) / 60;
}

/**
 * A weekly slot as [start, end) ranges in minutes since Monday 00:00. A slot that ends at or
 * before its start crosses midnight; one that runs past Sunday night wraps to Monday.
 */
export function slotRanges(slot: WeeklySlot): [number, number][] {
  const s = hhmmToMin(slot.start);
  const e = hhmmToMin(slot.end);
  if (s === null || e === null) return [];
  const base = WEEKDAYS.indexOf(slot.day) * 24 * 60;
  const start = base + s;
  const end = base + (e <= s ? e + 24 * 60 : e);
  if (end <= MIN_PER_WEEK) return [[start, end]];
  return [[start, MIN_PER_WEEK], [0, end - MIN_PER_WEEK]];
}

export function slotsOverlap(a: WeeklySlot, b: WeeklySlot): boolean {
  return slotRanges(a).some(([as, ae]) => slotRanges(b).some(([bs, be]) => as < be && bs < ae));
}

export function slotHours(slot: WeeklySlot): number {
  return spanHours(slot.start, slot.end);
}

export function utcIso(dt: DateTime): ISODateTime {
  return dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
}

/** First whole number in a goal target, e.g. '10 applications' → 10, '3.7 GPA' → 3.7. */
export function targetNumber(target: string): number | null {
  const m = /\d+(?:\.\d+)?/.exec(target);
  return m ? Number(m[0]) : null;
}
