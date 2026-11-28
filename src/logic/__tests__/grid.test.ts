import { describe, expect, it } from 'vitest';
import { freeRun, needsBreak, newGrid, reserve, runLength } from '../grid.js';

const M = 60_000;
const span = (from: number, to: number) => ({ startMs: from * M, endMs: to * M });
const cells = Array.from({ length: 6 }, (_, i) => ({ date: i < 4 ? 'a' : 'b', ...span(i * 30, i * 30 + 30) }));

describe('runLength', () => {
  const spans = [span(0, 60), span(60, 120), span(130, 190), span(300, 360)];

  it('counts blocks with gaps under 15 minutes as one run', () => {
    expect(runLength(spans, span(190, 250))).toBe(4);
    expect(runLength(spans, span(205, 265))).toBe(1);
    expect(runLength(spans, span(240, 300))).toBe(2);
  });

  it('asks for a break after two blocks in a row', () => {
    expect(needsBreak([span(0, 60)], span(60, 120))).toBe(false);
    expect(needsBreak(spans.slice(0, 2), span(120, 180))).toBe(true);
  });
});

describe('grid', () => {
  it('finds runs of free cells on one day and marks them used', () => {
    const grid = newGrid(cells);
    expect(freeRun(grid, 0, 3)).toEqual(span(0, 90));
    expect(freeRun(grid, 2, 3)).toBeNull(); // crosses into day b
    reserve(grid, 't', 'a', span(30, 60));
    expect(freeRun(grid, 0, 2)).toBeNull();
    expect(grid.dayHours.get('a')).toBe(0.5);
    expect(grid.spans).toEqual([span(30, 60)]);
  });
});
