// Where protected time could go instead, for one week, if the student lets it move.
import type { ISODate, PlanBlock, PlannerInput, ProtectedBlock, Weekday } from '../types/index.js';
import { busyTimes, overlaps, type Interval } from './busy.js';
import { protectedIn } from './limits.js';
import type { PlanChange } from './settings.js';
import { addDays, clockHours, dayInWeek, instantAt, instantMs, localDateOf, localMinuteOf, occursInWeek, toIso, weekNumberOf, zoneOf } from './time.js';

const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const STEP_MIN = 30;
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * A new slot of the same length in the same week for a protected block, or null. It never overlaps
 * sleep, classes, shifts, events, other protected time or a block that stays put. Slots after
 * `afterMs` (when the pressing work is due) come first, then the time of day closest to the old one.
 */
export function newSlot(input: PlannerInput, block: ProtectedBlock, weekStart: ISODate, fromMs: number, afterMs: number, kept: PlanBlock[]): PlanChange | null {
  const week = weekNumberOf(input, weekStart);
  const current = protectedIn(input, weekStart).find((b) => b.id === block.id);
  if (!current || !occursInWeek(current, week, weekStart)) return null;
  const zone = zoneOf(input);
  const oldStart = instantAt(dayInWeek(weekStart, current.day), current.start, zone);
  const length = Math.round(clockHours(current.start, current.end) * 60);
  const old: Interval = { startMs: oldStart, endMs: oldStart + length * 60_000 };
  if (old.startMs < fromMs) return null; // already under way or over
  const others = { ...input, protectedBlocks: input.protectedBlocks.filter((b) => b.id !== block.id) };
  const taken = [...busyTimes(others, weekStart, addDays(weekStart, 6)), ...kept.map((b) => ({ startMs: instantMs(b.start), endMs: instantMs(b.end) }))];

  let best: { day: Weekday; start: number; score: number[] } | null = null;
  for (const [index, day] of DAYS.entries()) {
    const date = dayInWeek(weekStart, day);
    for (let minute = 0; minute + length <= 1440; minute += STEP_MIN) {
      const startMs = instantAt(date, hhmm(minute), zone);
      const span = { startMs, endMs: startMs + length * 60_000 };
      if (startMs < fromMs || overlaps(span, old) || localMinuteOf(startMs, zone) !== minute) continue;
      if (localDateOf(toIso(span.endMs - 1), zone) !== date || taken.some((x) => overlaps(x, span))) continue;
      const score = [startMs >= afterMs ? 0 : 1, Math.abs(minute - minutesOf(current.start)), Math.abs(index - DAYS.indexOf(current.day))];
      if (!best || compare(score, best.score) < 0) best = { day, start: minute, score };
    }
  }
  if (!best) return null;
  return { type: 'move_protected', weekStart, blockId: block.id, day: best.day, start: hhmm(best.start), end: hhmm(best.start + length) };
}

const compare = (a: number[], b: number[]) => a.reduce((result, value, i) => result || value - b[i], 0);
