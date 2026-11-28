// What a plan actually uses beyond the student's usual limits, week by week.
import type { ISODate, PlanBlock, PlannerInput } from '../types/index.js';
import { lifeBlocks } from './day.js';
import { protectedIn } from './limits.js';
import { studySlots } from './slots.js';
import { dayInWeek, elapsedHours, instantAt, instantMs, localDateOf, mondayOf, weekBounds, zoneOf } from './time.js';

const HOUR_MS = 3_600_000;
const SLOT_MIN = 30;
const hoursOf = (b: PlanBlock) => elapsedHours(instantMs(b.start), instantMs(b.end));
const ahead = (blocks: PlanBlock[], week: ISODate, fromMs: number, zone: string) =>
  blocks.filter((b) => instantMs(b.start) >= fromMs && mondayOf(localDateOf(b.start, zone)) === week);

export interface WeekUse {
  weekStart: ISODate;
  extraH: number; // study above the usual daily limit
  outsideH: number; // study earlier or later than the usual hours
  freeH: number; // waking time left with nothing in it
  takenFreeH: number; // study sitting where the week's free time was meant to be
}

/** Waking hours from `fromMs` to the end of the week with nothing booked. */
function freeHours(input: PlannerInput, blocks: PlanBlock[], week: ISODate, fromMs: number): number {
  const zone = zoneOf(input);
  const allDay = { ...input, profile: { ...input.profile, preferredStudyStart: '00:00', preferredStudyEnd: '00:00' } };
  const start = Math.max(fromMs, weekBounds(week, zone).startMs);
  const end = weekBounds(week, zone).endMs;
  if (start >= end) return 0;
  const open = (studySlots(allDay, start, end, SLOT_MIN).length * SLOT_MIN) / 60;
  return Math.max(0, open - ahead(blocks, week, start, zone).reduce((sum, b) => sum + hoursOf(b), 0));
}

/** Measured against the original input's limits, so it shows the compromise, not the new limit. */
export function weekUse(base: PlannerInput, changed: PlannerInput, blocks: PlanBlock[], week: ISODate, fromMs: number): WeekUse {
  const zone = zoneOf(base);
  const { maxFlexHoursPerDay: cap, preferredStudyStart: from, preferredStudyEnd: to } = base.profile;
  const days = new Map<ISODate, number>();
  let outsideH = 0;
  for (const block of ahead(blocks, week, fromMs, zone)) {
    const date = localDateOf(block.start, zone);
    days.set(date, (days.get(date) ?? 0) + hoursOf(block));
    const open = instantAt(date, from, zone);
    const close = to > from ? instantAt(date, to, zone) : instantAt(date, '00:00', zone) + 24 * HOUR_MS;
    const inside = Math.max(0, Math.min(close, instantMs(block.end)) - Math.max(open, instantMs(block.start))) / HOUR_MS;
    outsideH += hoursOf(block) - inside;
  }
  const extraH = [...days.values()].reduce((sum, h) => sum + Math.max(0, h - cap), 0);
  const free = lifeBlocks(base, week).filter((x) => x.kind === 'free');
  const overlap = (b: PlanBlock, x: { startMs: number; endMs: number }) => Math.max(0, Math.min(instantMs(b.end), x.endMs) - Math.max(instantMs(b.start), x.startMs));
  const takenFreeH = ahead(blocks, week, fromMs, zone).reduce((sum, b) => sum + free.reduce((q, x) => q + overlap(b, x), 0), 0) / HOUR_MS;
  return { weekStart: week, extraH, outsideH, takenFreeH, freeH: freeHours(changed, blocks, week, fromMs) };
}

/** True when study now sits where this protected block used to be that week. */
export function usesSlotOf(input: PlannerInput, blockId: string, week: ISODate, blocks: PlanBlock[]): boolean {
  const zone = zoneOf(input);
  const old = protectedIn(input, week).find((b) => b.id === blockId);
  if (!old) return false;
  const date = dayInWeek(week, old.day);
  const startMs = instantAt(date, old.start, zone);
  const endMs = instantAt(date, old.end, zone) + (old.end < old.start ? 24 * HOUR_MS : 0);
  return blocks.some((b) => instantMs(b.start) < endMs && instantMs(b.end) > startMs);
}
