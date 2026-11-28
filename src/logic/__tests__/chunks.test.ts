import { describe, expect, it } from 'vitest';
import { chunkSizes, gridMinutes } from '../chunks.js';

describe('gridMinutes', () => {
  it('rounds hours up to the next half hour', () => {
    expect([gridMinutes(1), gridMinutes(1.2), gridMinutes(1.5), gridMinutes(1.65)]).toEqual([60, 90, 90, 120]);
  });

  it('ignores floating-point noise and never goes negative', () => {
    expect(gridMinutes(0.1 + 0.2 + 1.2)).toBe(90);
    expect(gridMinutes(-1)).toBe(0);
  });
});

describe('chunkSizes', () => {
  it('uses full blocks and one shorter one at the end', () => {
    expect(chunkSizes(480, 90)).toEqual([90, 90, 90, 90, 90, 30]);
    expect(chunkSizes(150, 60)).toEqual([60, 60, 30]);
    expect(chunkSizes(120, 60)).toEqual([60, 60]);
    expect(chunkSizes(0, 60)).toEqual([]);
  });
});
