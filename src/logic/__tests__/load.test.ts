import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types';
import { prepHours, upkeepHours, weightFactor } from '../demand';
import { weeklyCapacity } from '../index';
import { course, deliverable, shift, student } from './fixtures';

const NORMAL_WEEK = '2026-09-14'; // week 3

/** A student with no classes, work or protected time, so one thing can be measured at a time. */
const bare = (over: Partial<PlannerInput> = {}) =>
  student({ courses: [], shiftPatterns: [], protectedBlocks: [], ...over });

describe('weeklyCapacity', () => {
  it('reproduces the PRD example: 40.5 h', () => {
    expect(weeklyCapacity(student(), NORMAL_WEEK)).toBe(40.5);
  });

  it('accepts any date in the week', () => {
    expect(weeklyCapacity(student(), '2026-09-20')).toBe(40.5);
  });

  it('handles sleep that starts after midnight', () => {
    const input = student();
    input.profile.sleepStart = '00:30';
    input.profile.sleepEnd = '08:30';
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBe(40.5);
  });

  it('has no classes in a break week', () => {
    expect(weeklyCapacity(student(), '2026-11-09')).toBeCloseTo(40.5 + 13 * 0.9, 6);
  });

  it('counts biweekly classes, shifts and protected time in odd weeks only', () => {
    const slot = { day: 'THU', start: '15:00', end: '17:00', recurrence: 'biweekly' } as const;
    const inputs = [
      bare({ courses: [course({ classMeetings: [slot] })] }),
      bare({ shiftPatterns: [{ ...slot, jobLabel: 'Lab', offCampus: false }] }),
      bare({ protectedBlocks: [{ ...slot, id: 'p', label: 'Club' }] }),
    ];
    for (const input of inputs) {
      const free = weeklyCapacity(bare(), NORMAL_WEEK);
      expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(free - 1.8, 6); // week 3
      expect(weeklyCapacity(input, '2026-09-21')).toBeCloseTo(free, 6); // week 4
    }
  });

  it('replaces the usual shifts with the confirmed roster for that week only', () => {
    const input = student({ shifts: [shift('2026-09-15T22:00:00Z', '2026-09-16T03:00:00Z')] }); // 5 h
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(40.5 + 10 * 0.9, 6);
    expect(weeklyCapacity(input, '2026-09-21')).toBe(40.5);
  });

  it('ignores unconfirmed shifts', () => {
    const input = student({
      shifts: [shift('2026-09-15T22:00:00Z', '2026-09-16T03:00:00Z', { confirmed: false })],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBe(40.5);
  });

  it('blocks only onCallPct of an on-call shift', () => {
    const input = bare({
      shiftPatterns: [{ day: 'SUN', start: '12:00', end: '16:00', jobLabel: 'Library', offCampus: false, onCallPct: 50 }],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(weeklyCapacity(bare(), NORMAL_WEEK) - 2 * 0.9, 6);
  });

  it('subtracts only the part of a one-off event inside the week', () => {
    // Sun Sep 20 22:00 to Mon Sep 21 02:00 local
    const input = student({
      oneOffEvents: [{ id: 'e', title: 'Trip', start: '2026-09-21T04:00:00Z', end: '2026-09-21T08:00:00Z' }],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(40.5 - 2 * 0.9, 6);
    expect(weeklyCapacity(input, '2026-09-21')).toBeCloseTo(40.5 - 2 * 0.9, 6);
  });

  it('never goes below zero', () => {
    const input = student();
    input.profile.livingTimeH = 200;
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBe(0);
  });
});

describe('demand', () => {
  it('upkeep for a 3-credit normal course with a B target is 1.65 h', () => {
    expect(upkeepHours(student(), course(), NORMAL_WEEK)).toBeCloseTo(1.65, 10);
  });

  it('upkeep is 30% in a break week and follows pace', () => {
    expect(upkeepHours(student(), course(), '2026-11-09')).toBeCloseTo(0.495, 10);
    expect(upkeepHours(student({ pace: { upkeep: 1.2 } }), course(), NORMAL_WEEK)).toBeCloseTo(1.98, 10);
  });

  it('weight factor: 30% → 2.0, 40% → 2.67, 60% → 3.0, never under 0.5', () => {
    expect(weightFactor(30)).toBe(2);
    expect(weightFactor(40)).toBeCloseTo(2.67, 2);
    expect(weightFactor(60)).toBe(3);
    expect(weightFactor(2)).toBe(0.5);
  });

  it('the PRD reference course needs about 25.3 h of prep', () => {
    const c = course();
    const items = [
      deliverable({ id: 'mid', type: 'midterm', weightPct: 30 }),
      deliverable({ id: 'fin', type: 'final', weightPct: 40 }),
      deliverable({ id: 'case', type: 'case_report', weightPct: 15 }),
    ];
    expect(items.reduce((a, d) => a + prepHours(student(), c, d), 0)).toBeCloseTo(25.33, 2);
  });

  it('applies difficulty, target, pace and group share', () => {
    const hard = course({ difficulty: 'hard', targetBand: 'A' });
    const d = deliverable({ type: 'project', weightPct: 30, userSharePct: 25 });
    expect(prepHours(student({ pace: { project: 1.5 } }), hard, d)).toBeCloseTo(6 * 2 * 1.3 * 1.2 * 1.5 * 0.25, 10);
  });
});
