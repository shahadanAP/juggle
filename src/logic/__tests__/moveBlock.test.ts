import { describe, expect, it } from 'vitest';
import { canPlaceAt, moveBlock, newAdhocBlock } from '../moveBlock.js';
import { testInput } from '../../components/week/__tests__/weekFixture.js';
import type { PlanBlock, ScheduleResult } from '../../types/index.js';

const block: PlanBlock = { id: 'b1', taskId: 'prep:x', title: 'Study', kind: 'study', start: '2026-10-19T20:00:00Z', end: '2026-10-19T21:00:00Z', pinned: false, done: false };
const schedule: ScheduleResult = { blocks: [block], unplaced: [], options: [] };
const NOW = '2026-10-17T12:00:00Z';

describe('canPlaceAt', () => {
  it('accepts a genuinely free slot', () => {
    // Mon Oct 19, 9–10pm Denver (UTC-6): after the 10:00-11:15 class, well clear of sleep/shift.
    const check = canPlaceAt(testInput(), schedule, 'b1', '2026-10-20T03:00:00Z', '2026-10-20T04:00:00Z', NOW);
    expect(check.ok).toBe(true);
  });

  it('rejects a move onto a class', () => {
    // Mon Oct 19, 10:00-11:15 Denver class.
    const check = canPlaceAt(testInput(), schedule, 'b1', '2026-10-19T16:15:00Z', '2026-10-19T17:00:00Z', NOW);
    expect(check.ok).toBe(false);
  });

  it('rejects a move onto a shift', () => {
    // Tue Oct 20, 17:00-21:00 Denver shift pattern.
    const check = canPlaceAt(testInput(), schedule, 'b1', '2026-10-20T23:30:00Z', '2026-10-21T00:30:00Z', NOW);
    expect(check.ok).toBe(false);
  });

  it('rejects a move onto protected time', () => {
    // Sun, 16:00-20:00 Denver protected block. Oct 18, 2026 is a Sunday.
    const check = canPlaceAt(testInput(), schedule, 'b1', '2026-10-18T23:00:00Z', '2026-10-19T00:00:00Z', NOW);
    expect(check.ok).toBe(false);
  });

  it('rejects a move onto another block', () => {
    const other: PlanBlock = { id: 'b2', taskId: 'prep:y', title: 'Other', kind: 'study', start: '2026-10-20T03:00:00Z', end: '2026-10-20T04:00:00Z', pinned: false, done: false };
    const check = canPlaceAt(testInput(), { blocks: [block, other], unplaced: [], options: [] }, 'b1', '2026-10-20T03:30:00Z', '2026-10-20T04:30:00Z', NOW);
    expect(check.ok).toBe(false);
  });

  it('rejects a move outside the semester', () => {
    const check = canPlaceAt(testInput(), schedule, 'b1', '2027-01-05T03:00:00Z', '2027-01-05T04:00:00Z', NOW);
    expect(check.ok).toBe(false);
  });

  it('accepts a move to a different day entirely, same free hour of day', () => {
    // Mon Oct 19 9-10pm Denver -> Wed Oct 21 9-10pm Denver: a real cross-day move, not just a
    // same-day time change. Free on both days per the fixture (classes/shifts don't land there).
    const check = canPlaceAt(testInput(), schedule, 'b1', '2026-10-22T03:00:00Z', '2026-10-22T04:00:00Z', NOW);
    expect(check.ok).toBe(true);
  });
});

describe('moveBlock', () => {
  it('moves the block and pins it, leaving others untouched', () => {
    const next = moveBlock(schedule, 'b1', '2026-10-20T03:00:00Z', '2026-10-20T04:00:00Z');
    const moved = next.blocks.find((b) => b.id === 'b1')!;
    expect(moved.start).toBe('2026-10-20T03:00:00Z');
    expect(moved.end).toBe('2026-10-20T04:00:00Z');
    expect(moved.pinned).toBe(true);
    expect(next).not.toBe(schedule);
  });
});

describe('newAdhocBlock', () => {
  it('builds a pinned study block with its own adhoc taskId, not tied to any course', () => {
    const block = newAdhocBlock('Read Chapter 4', '2026-10-20T03:00:00Z', '2026-10-20T04:30:00Z');
    expect(block.title).toBe('Read Chapter 4');
    expect(block.start).toBe('2026-10-20T03:00:00Z');
    expect(block.end).toBe('2026-10-20T04:30:00Z');
    expect(block.kind).toBe('study');
    expect(block.pinned).toBe(true);
    expect(block.done).toBe(false);
    expect(block.taskId.startsWith('adhoc:')).toBe(true);
  });

  it('gives two blocks different ids and taskIds', () => {
    const a = newAdhocBlock('A', '2026-10-20T03:00:00Z', '2026-10-20T04:00:00Z');
    const b = newAdhocBlock('B', '2026-10-20T03:00:00Z', '2026-10-20T04:00:00Z');
    expect(a.id).not.toBe(b.id);
    expect(a.taskId).not.toBe(b.taskId);
  });

  it('can be validated with the same canPlaceAt used for a reschedule', () => {
    const draft = newAdhocBlock('Read Chapter 4', '2026-10-20T03:00:00Z', '2026-10-20T04:00:00Z');
    const check = canPlaceAt(testInput(), schedule, draft.id, draft.start, draft.end, NOW);
    expect(check.ok).toBe(true);
  });
});
