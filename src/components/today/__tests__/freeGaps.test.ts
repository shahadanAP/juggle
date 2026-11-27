import { describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { freeGaps } from '../dayLoadModel';

const at = (hour: number) => Date.UTC(2026, 10, 27, hour);
const event = (start: number, end: number): WeekItem => ({
  kind: 'event', id: `${start}`, title: 'Busy', start: new Date(at(start)).toISOString(), end: new Date(at(end)).toISOString(),
});

describe('freeGaps', () => {
  it('finds long free stretches, including the end of the day', () => {
    expect(freeGaps([event(14, 15), event(9, 10)], at(7), at(23))).toEqual([
      { from: at(10), to: at(14) },
      { from: at(15), to: at(23) },
    ]);
  });

  it('ignores short gaps and time covered by overlapping items', () => {
    expect(freeGaps([event(7, 20), event(9, 10), event(22, 23)], at(7), at(23))).toEqual([]);
  });
});
