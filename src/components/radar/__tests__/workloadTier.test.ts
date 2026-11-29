import { describe, expect, it } from 'vitest';
import type { SemesterWeek } from '../semesterModel';
import { groupByTier, tierOf } from '../workloadTier';

const week = (n: number, load: number, timing: SemesterWeek['timing'] = 'upcoming') => ({ weekStart: `2026-09-${String(n).padStart(2, '0')}`, weekNumber: n, load, timing }) as SemesterWeek;

describe('workload tiers', () => {
  it('splits at 55% and 85%', () => {
    expect([0, 0.54, 0.55, 0.85, 0.86, 1.2].map(tierOf)).toEqual(['low', 'low', 'moderate', 'moderate', 'high', 'high']);
  });
  it('groups weeks, counting what is still ahead and what is overloaded', () => {
    const g = groupByTier([week(1, 0.3, 'past'), week(2, 0.6), week(3, 0.9), week(4, 1.1), week(5, 0.4)]);
    expect(g.map((x) => [x.tier, x.weeks.length, x.ahead, x.overloaded])).toEqual([
      ['low', 2, 1, 0],
      ['moderate', 1, 1, 0],
      ['high', 2, 2, 1],
    ]);
  });
});
