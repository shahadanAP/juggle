import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlannerInput } from '../../types/index.js';
import { countedShare } from '../progress.js';
import { instantMs } from '../time.js';
import { student } from './fixtures.js';

const NOW = instantMs('2026-10-20T18:00:00Z');

const block = (over: Partial<PlanBlock> = {}): PlanBlock => ({
  id: 'prep:d1#1',
  taskId: 'prep:d1',
  title: 'Midterm prep',
  kind: 'study',
  start: '2026-10-19T15:00:00Z', // yesterday
  end: '2026-10-19T16:00:00Z',
  pinned: false,
  done: false,
  ...over,
});

const ahead = { start: '2026-10-21T15:00:00Z', end: '2026-10-21T16:00:00Z' };

const checkedIn = (answer: 'done' | 'partly' | 'not_done'): PlannerInput =>
  student({ checkins: [{ date: '2026-10-19', results: { 'prep:d1#1': answer } }] });

const reviewed = (answer: 'done' | 'partial' | 'skipped'): PlannerInput =>
  student({ weeklyReviews: [{ weekStart: '2026-10-19', results: { 'prep:d1#1': answer }, actualHours: {} }] });

describe('countedShare', () => {
  it('counts nothing for a block that is over with no answer', () => {
    expect(countedShare(student(), block(), NOW)).toBe(0);
  });

  it('counts a block that is still ahead or in progress as planned', () => {
    expect(countedShare(student(), block(ahead), NOW)).toBe(1);
    const running = { start: '2026-10-20T17:30:00Z', end: '2026-10-20T18:30:00Z' };
    expect(countedShare(student(), block(running), NOW)).toBe(1);
  });

  it('counts a block the student confirmed', () => {
    expect(countedShare(student(), block({ done: true }), NOW)).toBe(1);
    expect(countedShare(checkedIn('done'), block(), NOW)).toBe(1);
    expect(countedShare(reviewed('done'), block(), NOW)).toBe(1);
  });

  it('counts half of a block that was partly done', () => {
    expect(countedShare(checkedIn('partly'), block(), NOW)).toBe(0.5);
    expect(countedShare(reviewed('partial'), block(), NOW)).toBe(0.5);
  });

  it('counts nothing for a block answered as not done, even one still in progress', () => {
    const today = { start: '2026-10-19T17:30:00Z', end: '2026-10-19T18:30:00Z' };
    expect(countedShare(checkedIn('not_done'), block(today), instantMs(today.start))).toBe(0);
    expect(countedShare(reviewed('skipped'), block(), NOW)).toBe(0);
  });

  it('believes a "done" answer over an earlier "not done"', () => {
    const input = { ...checkedIn('not_done'), weeklyReviews: reviewed('done').weeklyReviews };
    expect(countedShare(input, block(), NOW)).toBe(1);
  });
});

describe('countedShare with a reused block id', () => {
  /** A new block on Wednesday that took the id of Monday's. */
  const reused = block(ahead);
  const later = instantMs('2026-10-22T18:00:00Z');

  it('does not treat a new block as done because of an old check-in', () => {
    expect(countedShare(checkedIn('done'), reused, later)).toBe(0);
  });

  it('does not drop a planned block because of an old "not done"', () => {
    expect(countedShare(checkedIn('not_done'), reused, NOW)).toBe(1);
  });

  it('ignores a review of an earlier week', () => {
    const nextWeek = block({ start: '2026-10-27T15:00:00Z', end: '2026-10-27T16:00:00Z' });
    expect(countedShare(reviewed('done'), nextWeek, instantMs('2026-11-01T18:00:00Z'))).toBe(0);
  });

  it('ignores answers dated after today', () => {
    const planned = block({ start: '2026-10-19T15:00:00Z', end: '2026-10-19T16:00:00Z' });
    const weekBefore = instantMs('2026-10-12T18:00:00Z');
    expect(countedShare(checkedIn('not_done'), planned, weekBefore)).toBe(1);
    expect(countedShare(reviewed('skipped'), planned, weekBefore)).toBe(1);
  });
});
