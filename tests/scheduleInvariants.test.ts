// Tests for the test helpers themselves, so a red property test always means a real scheduler bug:
// (a) a simple correct scheduler passes every check on random inputs (no false alarms), and
// (b) each check catches a hand-made broken schedule (no missed bugs).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { PlanBlock, PlannerInput, ScheduleResult } from '../src/types';
import { localToUtc, plannerCase, ZONE } from './helpers/plannerArbitrary';
import { fakeSchedule } from './helpers/fakeScheduler';
import {
  checkBreaks,
  checkDailyCap,
  checkDue,
  checkFrom,
  checkHoursAccounted,
  checkNoOverlap,
  checkPreferredHours,
  checkProtected,
  checkUniqueIds,
  expectedTasks,
} from './helpers/scheduleInvariants';

const allChecks = (input: PlannerInput, r: ScheduleResult, from: string) => [
  ...checkNoOverlap(input, r),
  ...checkUniqueIds(r),
  ...checkProtected(input, r),
  ...checkHoursAccounted(input, r),
  ...checkDue(input, r),
  ...checkFrom(r, from),
  ...checkDailyCap(input, r),
  ...checkPreferredHours(input, r),
  ...checkBreaks(input, r),
];

describe('random input generator', () => {
  it('produces inputs that cover the ranges in the task file', () => {
    const samples = fc.sample(plannerCase, { numRuns: 300, seed: 42 });
    const courses = samples.map((s) => s.input.courses.length);
    const jobs = samples.map((s) => new Set(s.input.shiftPatterns.map((p) => p.jobLabel)).size);
    const prot = samples.map((s) => s.input.protectedBlocks.length);
    expect([Math.min(...courses), Math.max(...courses)]).toEqual([1, 6]);
    expect([Math.min(...jobs), Math.max(...jobs)]).toEqual([0, 3]);
    expect([Math.min(...prot), Math.max(...prot)]).toEqual([0, 3]);
    for (const week of ['2026-03-02', '2025-10-27']) {
      expect(samples.some((s) => s.input.semesterStart === week), week).toBe(true); // weeks with a clock change
    }
  });
});

describe('checks have no false alarms', () => {
  it('a simple correct scheduler passes every check on 120 random inputs', () => {
    fc.assert(
      fc.property(plannerCase, ({ input, from }) => {
        const violations = allChecks(input, fakeSchedule(input, { from }), from);
        if (violations.length) throw new Error(violations.slice(0, 5).join('\n'));
      }),
      { numRuns: 120 },
    );
  }, 60_000);
});

// ---------- a small fixed student for the "catches bugs" tests ----------

const MON = '2026-09-07'; // week 2 of Fall 2026
const at = (date: string, h: number, m = 0) => localToUtc(date, h * 60 + m);
const input: PlannerInput = {
  semesterStart: '2026-08-31',
  semesterEnd: '2026-09-11',
  breakWeeks: [],
  profile: {
    timezone: ZONE,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    livingTimeH: 21,
    socialReserveH: 7,
    commuteH: 5,
    slack: 0.1,
    maxFlexHoursPerDay: 3,
    intlWorkCap: false,
    preferredStudyStart: '08:00',
    preferredStudyEnd: '22:00',
    notifications: { email: false, crunch: true, deadlines: true, weeklyReview: true },
  },
  goals: [],
  courses: [{
    id: 'c1', code: 'TEST 101', name: 'Test', credits: 3, difficulty: 'normal', targetBand: 'B',
    classMeetings: [{ day: 'TUE', start: '09:00', end: '10:00' }],
    deliverables: [{ id: 'c1-a1', courseId: 'c1', title: 'Assignment', type: 'assignment', due: at('2026-09-09', 18), weightPct: 15, status: 'scheduled' }],
  }],
  shiftPatterns: [],
  shifts: [],
  protectedBlocks: [{ id: 'p1', label: 'Lunch with family', day: 'MON', start: '12:00', end: '13:00' }],
  applications: [],
  oneOffEvents: [],
  checkins: [],
  weeklyReviews: [],
  pace: {},
  grades: [],
};
const from = at('2026-08-31', 0);
const good = fakeSchedule(input, { from });
const block = (id: string, taskId: string, start: string, end: string): PlanBlock =>
  ({ id, taskId, title: taskId, kind: 'study', start, end, pinned: false, done: false });
const withBlocks = (extra: PlanBlock[], drop: (b: PlanBlock) => boolean = () => false): ScheduleResult =>
  ({ ...good, blocks: [...good.blocks.filter((b) => !drop(b)), ...extra] });
// A free week-2 Monday morning slot and the prep task it belongs to (2 h of assignment prep).
const prep = 'prep:c1-a1';
const freeDropPrep = (b: PlanBlock) => b.taskId === prep;

describe('checks catch broken schedules', () => {
  it('the baseline schedule is clean, and the task list matches the formulas', () => {
    expect(allChecks(input, good, from)).toEqual([]);
    expect(expectedTasks(input).find((t) => t.taskId === prep)?.hours).toBeCloseTo(2, 10);
  });

  it('(1) a block during sleep, class time or on top of another block', () => {
    expect(checkNoOverlap(input, withBlocks([block('x', 'upkeep:c1:2026-09-07', at(MON, 2), at(MON, 3))]))).toEqual([expect.stringContaining('sleep')]);
    expect(checkNoOverlap(input, withBlocks([block('x', 'upkeep:c1:2026-09-07', at('2026-09-08', 9), at('2026-09-08', 10))]))).toEqual([expect.stringContaining('TEST 101 class')]);
    const twin = good.blocks[0];
    expect(checkNoOverlap(input, withBlocks([{ ...twin, id: 'twin' }])).length).toBeGreaterThan(0);
  });

  it('(1) ignores classes in a break week and biweekly classes in even weeks', () => {
    const breakInput = { ...input, breakWeeks: ['2026-09-07'] };
    expect(checkNoOverlap(breakInput, withBlocks([block('x', 'upkeep:c1:2026-09-07', at('2026-09-08', 9), at('2026-09-08', 10))]))).toEqual([]);
    const biweekly = { ...input, courses: [{ ...input.courses[0], classMeetings: [{ day: 'TUE' as const, start: '09:00', end: '10:00', recurrence: 'biweekly' as const }] }] };
    expect(checkNoOverlap(biweekly, withBlocks([block('x', 'upkeep:c1:2026-09-07', at('2026-09-08', 9), at('2026-09-08', 10))]))).toEqual([]);
  });

  it('(2) a block in protected time', () => {
    expect(checkProtected(input, withBlocks([block('x', 'upkeep:c1:2026-09-07', at(MON, 12), at(MON, 13))]))).toHaveLength(1);
  });

  it('(4) work that disappears, or a task that came from nowhere', () => {
    expect(checkHoursAccounted(input, withBlocks([], freeDropPrep))).toEqual([expect.stringContaining('dropped silently')]);
    expect(checkHoursAccounted(input, withBlocks([block('x', 'prep:ghost', at(MON, 15), at(MON, 16))]))).toEqual([expect.stringContaining('not derived')]);
    const dropped = withBlocks([], freeDropPrep);
    expect(checkHoursAccounted(input, { ...dropped, unplaced: [{ taskId: prep, title: prep, hours: 2, reason: 'No room' }] })).toEqual([]);
  });

  it('(5) a block that ends after the due time', () => {
    const late = withBlocks([block('late', prep, at('2026-09-09', 17, 30), at('2026-09-09', 18, 30))], freeDropPrep);
    expect(checkDue(input, late)).toEqual([expect.stringContaining('after its due time')]);
  });

  it('(6) more study hours in a day than the cap', () => {
    const day = '2026-09-10';
    const four = [9, 11, 13, 15].map((h, i) => block(`d${i}`, 'upkeep:c1:2026-09-07', at(day, h), at(day, h + 1)));
    expect(checkDailyCap(input, withBlocks(four))).toEqual([expect.stringContaining('cap is 3 h')]);
  });

  it('(7) a block outside preferred study hours', () => {
    expect(checkPreferredHours(input, withBlocks([block('x', 'upkeep:c1:2026-09-07', at(MON, 7), at(MON, 8))]))).toHaveLength(1);
    expect(checkPreferredHours(input, withBlocks([block('x', 'upkeep:c1:2026-09-07', at(MON, 21, 30), at(MON, 22, 30))]))).toHaveLength(1);
  });

  it('(8) three chunks back to back with no break', () => {
    const day = '2026-09-11';
    const three = [14, 15, 16].map((h, i) => block(`r${i}`, 'upkeep:c1:2026-09-07', at(day, h), at(day, h + 1)));
    expect(checkBreaks(input, withBlocks(three))).toHaveLength(1);
    const withBreak = [block('r0', 'u', at(day, 14), at(day, 15)), block('r1', 'u', at(day, 15), at(day, 16)), block('r2', 'u', at(day, 16, 15), at(day, 17, 15))];
    expect(checkBreaks(input, withBlocks(withBreak))).toEqual([]);
  });

  it('handles a clock change: 11 pm on the 25-hour day (Sun Nov 2, 2025) is still sleep', () => {
    const dst: PlannerInput = { ...input, semesterStart: '2025-10-27', semesterEnd: '2025-11-07', courses: [{ ...input.courses[0], deliverables: [] }] };
    const r: ScheduleResult = { blocks: [block('x', 'upkeep:c1:2025-10-27', at('2025-11-02', 22, 30), at('2025-11-02', 23, 30))], unplaced: [], options: [] };
    expect(checkNoOverlap(dst, r)).toEqual([expect.stringContaining('sleep')]);
    expect(at('2025-11-02', 1)).toBe('2025-11-02T07:00:00Z'); // still UTC-6 before the change
    expect(at('2025-11-02', 23)).toBe('2025-11-03T06:00:00Z'); // UTC-7 after it
  });

  it('follows the time-zone database for Calgary in fall 2026 (no hard-coded offsets)', () => {
    // tz data 2026e: Alberta stays on UTC-6 after Nov 1, 2026. If this fails, the tz data changed:
    // re-check docs/tasks/william.md's "UTC-7 after Nov 1" note with the team.
    expect(at('2026-10-21', 18)).toBe('2026-10-22T00:00:00Z');
    expect(at('2026-11-20', 18)).toBe('2026-11-21T00:00:00Z');
  });
});
