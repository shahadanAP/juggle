import { describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { daySpans } from '../dayLoadModel';

const shift = (id: string, start: string, end: string): WeekItem => ({
  kind: 'shift', id, title: 'Cafe', projected: false, offCampus: true, start, end,
});

describe('daySpans', () => {
  it('joins back-to-back sittings and keeps separate ones apart, earliest first', () => {
    const spans = daySpans(
      [
        shift('c', '2026-11-28T03:00:00Z', '2026-11-28T04:00:00Z'),
        shift('a', '2026-11-27T16:00:00Z', '2026-11-27T17:00:00Z'),
        shift('b', '2026-11-27T17:00:00Z', '2026-11-27T18:00:00Z'),
      ],
      (i) => i.title,
    );
    expect(spans.map((s) => [s.start, s.end])).toEqual([
      ['2026-11-27T16:00:00Z', '2026-11-27T18:00:00Z'],
      ['2026-11-28T03:00:00Z', '2026-11-28T04:00:00Z'],
    ]);
  });
});
