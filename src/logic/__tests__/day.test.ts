import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { lifeBlocks, type LifeKind } from '../day.js';
import { outingsIn } from '../outings.js';
import { DEFAULT_RULES } from '../rules.js';
import { elapsedHours } from '../time.js';
import { student } from './fixtures.js';

const WEEK = '2026-10-19';
const base = student();
const withProfile = (over: Partial<PlannerInput['profile']>) => ({ ...base, profile: { ...base.profile, ...over } });
const hoursOf = (input: PlannerInput, kind: LifeKind) =>
  lifeBlocks(input, WEEK).filter((b) => b.kind === kind).reduce((sum, b) => sum + elapsedHours(b.startMs, b.endMs), 0);

describe('the daily life model', () => {
  it("shares the student's weekly travel time over the trips they really make", () => {
    const { outings, tripMs } = outingsIn(base, WEEK, DEFAULT_RULES);
    expect(outings.length).toBeGreaterThan(0);
    // 5 hours a week, give or take the rounding of each trip.
    expect(hoursOf(base, 'travel')).toBeGreaterThanOrEqual(base.profile.commuteH - 0.5);
    expect(hoursOf(base, 'travel')).toBeLessThanOrEqual(base.profile.commuteH + (outings.length * 2 * 5) / 60);
    expect(tripMs).toBeGreaterThan(0);
  });

  it('has one commute to campus and one home on a day with classes, however far apart they are', () => {
    const twoClasses: PlannerInput = {
      ...base,
      shiftPatterns: [],
      shifts: [],
      oneOffEvents: [],
      courses: [{ ...base.courses[0], classMeetings: [{ day: 'TUE', start: '09:30', end: '10:45' }, { day: 'TUE', start: '15:00', end: '16:15' }] }],
    };
    const { outings } = outingsIn(twoClasses, WEEK, DEFAULT_RULES);
    const tuesday = outings.filter((o) => o.visits.length > 0 && new Date(o.startMs).getUTCDay() === 2);
    expect(tuesday).toHaveLength(1);
    expect(tuesday[0].visits).toHaveLength(2);
  });

  it('has no travel when the student has none', () => {
    expect(hoursOf(withProfile({ commuteH: 0 }), 'travel')).toBe(0);
  });

  it('gives a longer rest after a longer shift', () => {
    const shift = (end: string): PlannerInput => ({ ...base, courses: [], shiftPatterns: [{ day: 'SAT', start: '10:00', end, jobLabel: 'Cafe', offCampus: true }] });
    expect(hoursOf(shift('13:00'), 'rest')).toBe(0);
    expect(hoursOf(shift('17:00'), 'rest')).toBeLessThan(hoursOf(shift('19:00'), 'rest'));
  });

  it("sizes meals, chores and free time from the student's own hours", () => {
    expect(hoursOf(withProfile({ livingTimeH: 28 }), 'meal')).toBeGreaterThan(hoursOf(withProfile({ livingTimeH: 14 }), 'meal'));
    expect(hoursOf(withProfile({ socialReserveH: 0 }), 'free')).toBe(0);
    expect(hoursOf(base, 'free')).toBeCloseTo(base.profile.socialReserveH, 5);
    expect(hoursOf(withProfile({ livingTimeH: 0 }), 'chores')).toBe(0);
  });

  it('never lays life over a commitment, and is the same every time', () => {
    const blocks = lifeBlocks(base, WEEK);
    expect(lifeBlocks(base, WEEK)).toEqual(blocks);
    const visits = outingsIn(base, WEEK, DEFAULT_RULES).outings.flatMap((o) => o.visits);
    for (const b of blocks.filter((x) => x.kind !== 'travel')) {
      expect(visits.filter((v) => v.startMs < b.endMs && v.endMs > b.startMs), `${b.label}`).toEqual([]);
    }
  });
});
