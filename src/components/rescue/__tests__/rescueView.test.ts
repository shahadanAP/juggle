import { describe, expect, it } from 'vitest';
import type { RescueTask } from '../../../logic';
import { lanes } from '../calendarLanes';
import { gapText, pileUp } from '../rescueText';

const task = (id: string, due: string, needH = 2) => ({ id, due, needH }) as RescueTask;

describe('rescue view', () => {
  it('puts overlapping blocks side by side and leaves the others full width', () => {
    const at = (startMs: number, endMs: number) => ({ startMs, endMs });
    expect(lanes([at(0, 10), at(5, 8), at(8, 12), at(20, 22)])).toEqual([
      { lane: 0, of: 2 },
      { lane: 1, of: 2 },
      { lane: 1, of: 2 },
      { lane: 0, of: 1 },
    ]);
  });

  it('says how close deadlines are and spots a pile-up', () => {
    expect(gapText('2026-10-29T10:00:00Z', '2026-10-30T04:00:00Z')).toEqual({ text: '18 h later', close: true });
    expect(gapText('2026-10-01T00:00:00Z', '2026-10-05T00:00:00Z')).toEqual({ text: '4 days later', close: false });
    expect(pileUp([task('a', '2026-10-29T00:00:00Z'), task('b', '2026-10-30T00:00:00Z'), task('c', '2026-11-20T00:00:00Z')])).toBe('2 deadlines land within 24 hours of each other');
    expect(pileUp([task('a', '2026-10-29T00:00:00Z'), task('b', '2026-10-30T00:00:00Z', 0)])).toBeNull();
  });
});
