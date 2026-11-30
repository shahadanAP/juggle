// The study limits and protected time as they stand in one week, after the student's applied changes.
import type { ISODate, PlannerInput, ProtectedBlock } from '../types/index.js';
import { changesIn } from './settings.js';
import { mondayOf } from './time.js';

const HOUR_MS = 3_600_000;

/** The most study hours allowed on a date. */
export function dayLimit(input: PlannerInput): (date: ISODate) => number {
  const base = input.profile.maxFlexHoursPerDay;
  // The scheduler asks about the same few dates thousands of times while it plans.
  const known = new Map<ISODate, number>();
  return (date) => {
    let limit = known.get(date);
    if (limit === undefined) {
      limit = base + changesIn(input, mondayOf(date)).reduce((most, c) => (c.type === 'more_study' ? Math.max(most, c.extraDayHours) : most), 0);
      known.set(date, limit);
    }
    return limit;
  };
}

/** How much earlier and later than usual study may go on a date. */
export function extraWindowMs(input: PlannerInput, date: ISODate): number {
  return changesIn(input, mondayOf(date)).reduce((most, c) => (c.type === 'more_study' ? Math.max(most, c.extraWindowH) : most), 0) * HOUR_MS;
}

/** Protected time in one week: a block the student moved for that week sits in its new slot. */
export function protectedIn(input: PlannerInput, weekStart: ISODate): ProtectedBlock[] {
  const moves = changesIn(input, weekStart);
  return input.protectedBlocks.map((block) => {
    const move = moves.find((c) => c.type === 'move_protected' && c.blockId === block.id);
    return move?.type === 'move_protected' ? { ...block, day: move.day, start: move.start, end: move.end } : block;
  });
}
