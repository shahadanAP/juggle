import { describe, expect, it } from 'vitest';
import type { DaySpan } from '../dayLoadModel';
import { layoutTags } from '../dayTagLayout';

const from = Date.parse('2026-11-27T14:00:00Z');
const span = (key: string, hour: number, hours = 1): DaySpan => ({
  key, kind: 'study', name: 'FNCE 341', title: 'Prep',
  start: new Date(from + hour * 3_600_000).toISOString(),
  end: new Date(from + (hour + hours) * 3_600_000).toISOString(),
});
const lay = (spans: DaySpan[]) => layoutTags(spans, from, 16, () => 'Study · 1 h');

describe('layoutTags', () => {
  it('centres a tag over its hours', () => {
    expect(lay([span('a', 2, 4)])[0].at).toBe(4 / 16);
  });

  it('stacks tags that would collide, and reuses the bottom row when there is room', () => {
    expect(lay([span('a', 8), span('b', 9), span('c', 15)]).map((t) => t.lane)).toEqual([0, 1, 0]);
  });

  it('keeps tags in one row when the chart is wide enough', () => {
    const wide = layoutTags([span('a', 6), span('b', 8), span('c', 10)], from, 16, () => 'Study · 1 h', 900);
    expect(wide.map((t) => t.lane)).toEqual([0, 0, 0]);
  });

  it('leaves out a tag that fits in no row', () => {
    expect(lay([span('a', 6), span('b', 7), span('c', 8), span('d', 9)]).map((t) => t.span.key)).toEqual(['a', 'b', 'c']);
  });
});
