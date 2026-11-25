import { describe, expect, it } from 'vitest';
import type { FixSuggestion, PlanBlock, PlannerInput, ScheduleResult } from '../../../types';
import { isActionableFix, movedBlocksKept, pinnedHoursInWeek, planFixMove } from '../applyFix';
import { splitLinks } from '../radarUtils';

const TZ = 'America/Edmonton';
const NOW = '2026-10-01T18:00:00Z'; // Thu Oct 1, noon local

function input(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    semesterStart: '2026-09-07',
    semesterEnd: '2026-12-18',
    breakWeeks: [],
    profile: {
      timezone: TZ,
      sleepStart: '23:00',
      sleepEnd: '07:00',
      livingTimeH: 21,
      socialReserveH: 7,
      commuteH: 5,
      slack: 0.1,
      maxFlexHoursPerDay: 6,
      intlWorkCap: false,
      preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00',
      notifications: { email: false, crunch: false, deadlines: false, weeklyReview: false },
    },
    goals: [],
    courses: [],
    shiftPatterns: [],
    shifts: [],
    protectedBlocks: [],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
    ...overrides,
  };
}

function block(n: number, start: string, extra: Partial<PlanBlock> = {}): PlanBlock {
  const s = new Date(start);
  return {
    id: `prep:d1#${n}`,
    taskId: 'prep:d1',
    title: 'FNCE 341 midterm prep',
    kind: 'study',
    start,
    end: new Date(s.getTime() + 3_600_000).toISOString().replace('.000', ''),
    pinned: false,
    done: false,
    ...extra,
  };
}

const FIX: FixSuggestion = {
  weekStart: '2026-10-12',
  taskId: 'prep:d1',
  text: 'Start FNCE 341 midterm prep in week 5 (moves 2 h)',
  hoursMoved: 2,
  toWeekStart: '2026-10-05',
};

describe('planFixMove', () => {
  it('moves the latest red-week chunks into the earliest free time of the target week, pinned', () => {
    const schedule: ScheduleResult = {
      blocks: [block(1, '2026-10-12T15:00:00Z'), block(2, '2026-10-13T15:00:00Z'), block(3, '2026-10-14T15:00:00Z')],
      unplaced: [],
      options: [],
    };
    const before = structuredClone(schedule);
    const r = planFixMove(input(), schedule, FIX, { now: NOW, targetWeekNumber: 5 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.hoursMoved).toBe(2);
    expect(r.plan.moved.map((b) => b.id)).toEqual(['prep:d1#3', 'prep:d1#2']);
    // Mon Oct 5, 8 am and 9 am local (UTC-6).
    expect(r.plan.moved.map((b) => b.start)).toEqual(['2026-10-05T14:00:00Z', '2026-10-05T15:00:00Z']);
    expect(r.plan.moved.every((b) => b.pinned)).toBe(true);
    expect(r.plan.locked).toHaveLength(3);
    expect(r.plan.locked.find((b) => b.id === 'prep:d1#1')).toEqual(schedule.blocks[0]);
    expect(schedule).toEqual(before); // never mutates
  });

  it('never overlaps classes, shifts, protected time, events or other blocks, and keeps ≤ 2 chunks a day', () => {
    const busy = input({
      courses: [
        {
          id: 'c',
          code: 'ACCT 323',
          name: 'Accounting',
          credits: 3,
          difficulty: 'normal',
          targetBand: 'B',
          classMeetings: [{ day: 'MON', start: '08:00', end: '10:00' }],
          deliverables: [],
        },
      ],
      shiftPatterns: [{ day: 'MON', start: '10:00', end: '14:00', jobLabel: 'Cafe', offCampus: true }],
      protectedBlocks: [{ id: 'p', label: 'Family', day: 'MON', start: '14:00', end: '15:00' }],
      oneOffEvents: [{ id: 'e', title: 'Interview', start: '2026-10-05T21:00:00Z', end: '2026-10-05T22:00:00Z' }],
    });
    const other: PlanBlock = { ...block(9, '2026-10-05T22:00:00Z'), id: 'upkeep:x#1', taskId: 'upkeep:x' };
    const schedule: ScheduleResult = {
      blocks: [other, block(1, '2026-10-12T15:00:00Z'), block(2, '2026-10-13T15:00:00Z'), block(3, '2026-10-14T15:00:00Z')],
      unplaced: [],
      options: [],
    };
    const r = planFixMove(busy, schedule, { ...FIX, hoursMoved: 3 }, { now: NOW, targetWeekNumber: 5 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Mon: class 8–10, shift 10–14, protected 14–15, event 15–16, other block 16–17 → 17:00 and 18:00, then Tue 8 am.
    expect(r.plan.moved.map((b) => b.start)).toEqual(['2026-10-05T23:00:00Z', '2026-10-06T00:00:00Z', '2026-10-06T14:00:00Z']);
  });

  it('uses unplaced chunk ids when the task has no blocks in the red week', () => {
    const schedule: ScheduleResult = {
      blocks: [block(1, '2026-10-01T20:00:00Z', { done: true })],
      unplaced: [{ taskId: 'prep:d1', title: 'FNCE 341 midterm prep', hours: 3, reason: 'No free time' }],
      options: [],
    };
    const r = planFixMove(input(), schedule, FIX, { now: NOW, targetWeekNumber: 5 });
    expect(r.ok && r.plan.moved.map((b) => b.id)).toEqual(['prep:d1#2', 'prep:d1#3']);
  });

  it('explains when the target week has passed or there is nothing to move', () => {
    const schedule: ScheduleResult = { blocks: [block(1, '2026-10-12T15:00:00Z')], unplaced: [], options: [] };
    const past = planFixMove(input(), schedule, { ...FIX, toWeekStart: '2026-09-21' }, { now: NOW, targetWeekNumber: 3, targetWeekLabel: 'Week 3' });
    expect(past).toEqual({ ok: false, reason: expect.stringContaining('Week 3 has already passed') });
    const nothing = planFixMove(input(), { blocks: [], unplaced: [], options: [] }, FIX, { now: NOW, targetWeekNumber: 5 });
    expect(nothing.ok).toBe(false);
  });

  it('starts no earlier than now when the target week is the current one', () => {
    const schedule: ScheduleResult = { blocks: [block(1, '2026-10-12T15:00:00Z')], unplaced: [], options: [] };
    const r = planFixMove(input(), schedule, { ...FIX, toWeekStart: '2026-09-28', hoursMoved: 1 }, { now: NOW, targetWeekNumber: 4 });
    expect(r.ok && r.plan.moved[0].start).toBe('2026-10-01T18:30:00Z'); // Thu 12:30 pm local
  });
});

describe('helpers', () => {
  it('isActionableFix rejects guidance-only suggestions', () => {
    expect(isActionableFix(FIX)).toBe(true);
    expect(isActionableFix({ ...FIX, taskId: '', hoursMoved: 0, toWeekStart: FIX.weekStart })).toBe(false);
  });

  it('pinnedHoursInWeek and movedBlocksKept read the schedule', () => {
    const pinned = block(1, '2026-10-05T14:00:00Z', { pinned: true });
    const schedule: ScheduleResult = { blocks: [pinned, block(2, '2026-10-06T14:00:00Z')], unplaced: [], options: [] };
    expect(pinnedHoursInWeek(schedule, 'prep:d1', '2026-10-05', TZ)).toBe(1);
    expect(pinnedHoursInWeek(schedule, 'prep:d1', '2026-10-12', TZ)).toBe(0);
    expect(movedBlocksKept(schedule, [pinned])).toBe(true);
    expect(movedBlocksKept({ ...schedule, blocks: [] }, [pinned])).toBe(false);
  });

  it('splitLinks pulls URLs out of a message', () => {
    expect(splitLinks('Over the limit. Planning aid only. https://www.canada.ca/x.html')).toEqual({
      text: 'Over the limit. Planning aid only.',
      urls: ['https://www.canada.ca/x.html'],
    });
  });
});
