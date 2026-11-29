import { describe, expect, it } from 'vitest';
import type { Course, GradeEntry } from '../../types/index.js';
import { BAND_A_PCT, BAND_B_PCT, BAND_C_PCT, gradeStatus } from '../index.js';
import { course, deliverable } from './fixture.js';

/** A course with items of these weights (ids d1, d2, …) and target band. */
function withWeights(weights: number[], band: Course['targetBand'] = 'B'): Course {
  return course({
    id: 'c1',
    targetBand: band,
    deliverables: weights.map((w, i) => deliverable({ id: `d${i + 1}`, weightPct: w })),
  });
}
const marks = (...scores: (number | null)[]): GradeEntry[] =>
  scores.flatMap((s, i) => (s === null ? [] : [{ deliverableId: `d${i + 1}`, scorePct: s }]));

describe('gradeStatus: bands', () => {
  it('uses A 85, B 75, C 65', () => {
    expect([BAND_A_PCT, BAND_B_PCT, BAND_C_PCT]).toEqual([85, 75, 65]);
  });
});

// Each case worked by hand: needed = (target × total − points) ÷ remaining weight.
describe('gradeStatus: 10 hand-calculated cases (FR-13 acceptance)', () => {
  it('1. nothing graded yet: no average, the whole course needs the band', () => {
    const s = gradeStatus(withWeights([20, 30, 50], 'B'), []);
    expect(s).toEqual({ courseId: 'c1', currentPct: null, weightDonePct: 0, neededOnRemainingPct: 75, onTrack: true });
  });

  it('2. one item: 80 on a 20% quiz → 80 now, 73.75 needed on the other 80% for a B', () => {
    // points 16; (75 − 16) ÷ 80 = 73.75
    const s = gradeStatus(withWeights([20, 30, 50], 'B'), marks(80));
    expect(s.currentPct).toBe(80);
    expect(s.weightDonePct).toBe(20);
    expect(s.neededOnRemainingPct).toBe(73.75);
    expect(s.onTrack).toBe(true);
  });

  it('3. two items: 80 and 60 on 20% + 30% → 68 now, 82 needed on the final for a B', () => {
    // points 16 + 18 = 34 over 50 → 68; (75 − 34) ÷ 50 = 82
    const s = gradeStatus(withWeights([20, 30, 50], 'B'), marks(80, 60));
    expect(s.currentPct).toBe(68);
    expect(s.weightDonePct).toBe(50);
    expect(s.neededOnRemainingPct).toBe(82);
    expect(s.onTrack).toBe(false);
  });

  it('4. aiming for an A after 90 and 88: 88.8 now, 81.2 needed', () => {
    // points 18 + 26.4 = 44.4 over 50 → 88.8; (85 − 44.4) ÷ 50 = 81.2
    const s = gradeStatus(withWeights([20, 30, 50], 'A'), marks(90, 88));
    expect(s.currentPct).toBeCloseTo(88.8, 6);
    expect(s.neededOnRemainingPct).toBeCloseTo(81.2, 6);
    expect(s.onTrack).toBe(true);
  });

  it('5. out of reach: 40 on a 60% midterm needs 152.5 on the rest for an A', () => {
    // points 24; (85 − 24) ÷ 40 = 152.5
    const s = gradeStatus(withWeights([60, 40], 'A'), marks(40));
    expect(s.currentPct).toBe(40);
    expect(s.neededOnRemainingPct).toBe(152.5);
    expect(s.onTrack).toBe(false);
  });

  it('6. already secured: 100 on 70% of the course needs below 0 for a C', () => {
    // points 70; (65 − 70) ÷ 30 = −16.67
    const s = gradeStatus(withWeights([70, 30], 'C'), marks(100));
    expect(s.neededOnRemainingPct).toBeCloseTo(-16.666667, 5);
    expect(s.onTrack).toBe(true);
  });

  it('7. everything graded: needed is null and onTrack compares the final average', () => {
    // 0.25×80 + 0.25×70 + 0.5×74 = 20 + 17.5 + 37 = 74.5 → just under a B
    const s = gradeStatus(withWeights([25, 25, 50], 'B'), marks(80, 70, 74));
    expect(s.currentPct).toBe(74.5);
    expect(s.weightDonePct).toBe(100);
    expect(s.neededOnRemainingPct).toBeNull();
    expect(s.onTrack).toBe(false);
  });

  it('8. exactly on the band counts as on track', () => {
    // 0.5×70 + 0.5×80 = 75
    const s = gradeStatus(withWeights([50, 50], 'B'), marks(70, 80));
    expect(s.currentPct).toBe(75);
    expect(s.onTrack).toBe(true);
  });

  it('9. graded items out of order: only the 30% item is in', () => {
    // points 0.3×90 = 27 over 30 → 90; (75 − 27) ÷ 70 = 68.571…
    const s = gradeStatus(withWeights([20, 30, 50], 'B'), marks(null, 90));
    expect(s.currentPct).toBe(90);
    expect(s.weightDonePct).toBe(30);
    expect(s.neededOnRemainingPct).toBeCloseTo(68.571429, 5);
  });

  it('10. weights that add to 80 (a TBA item has no weight yet) are measured against 80', () => {
    // total 80; points 0.4×75 = 30; band B = 0.75 × 80 = 60 points; (60 − 30) ÷ 40 = 75
    const s = gradeStatus(withWeights([40, 40, 0], 'B'), marks(75));
    expect(s.weightDonePct).toBe(40);
    expect(s.currentPct).toBe(75);
    expect(s.neededOnRemainingPct).toBe(75);
  });
});

describe('gradeStatus: edge cases', () => {
  it('ignores marks for other courses and zero-weight items', () => {
    const s = gradeStatus(withWeights([50, 50, 0]), [
      { deliverableId: 'other', scorePct: 10 },
      { deliverableId: 'd3', scorePct: 0 },
    ]);
    expect(s.currentPct).toBeNull();
    expect(s.weightDonePct).toBe(0);
  });

  it('a course with no weighted items has nothing left to need', () => {
    const s = gradeStatus(withWeights([0, 0]), []);
    expect(s.neededOnRemainingPct).toBeNull();
    expect(s.currentPct).toBeNull();
  });
});
