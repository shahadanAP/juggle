import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types';
import { weeklyCapacity } from '../index';
import { course, shift, student } from './fixtures';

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
