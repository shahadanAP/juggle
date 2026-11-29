import { describe, expect, it } from 'vitest';
import type { ChangeEvent } from '../../types/index.js';
import { buildSchedule, whatIf } from '../index.js';
import { busyTerm, shift } from './fixtures.js';

const input = busyTerm();
const NOW = '2026-09-28T06:00:00Z';
const current = buildSchedule(input, { from: NOW });
const extraShift: ChangeEvent = { type: 'add_shift', shift: shift('2026-10-07T15:00:00Z', '2026-10-07T23:00:00Z', { id: 'x' }) };

describe('whatIf', () => {
  it('shows the radar before and after, and what would move', () => {
    const result = whatIf(input, current, extraShift, NOW);
    const week = (list: typeof result.before) => list.find((w) => w.weekStart === '2026-10-05')!;
    expect(result.before).toHaveLength(16);
    expect(week(result.after).capacityH).toBeCloseTo(week(result.before).capacityH - 8 * 0.9, 6);
    expect(result.diff.moved.length + result.diff.added.length).toBeGreaterThan(0);
  });

  it('changes nothing it was given', () => {
    const [i, c, x] = [structuredClone(input), structuredClone(current), structuredClone(extraShift)];
    whatIf(input, current, extraShift, NOW);
    expect([input, current, extraShift]).toEqual([i, c, x]);
  });

  it('runs in under 500 ms for a 16-week, 6-course term', () => {
    // Best of three, so a busy test machine doesn't decide the result.
    const runs = [1, 2, 3].map(() => {
      const start = performance.now();
      whatIf(input, current, extraShift, NOW);
      return performance.now() - start;
    });
    expect(Math.min(...runs)).toBeLessThan(500);
  });
});
