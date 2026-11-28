import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gradeStatus } from '../../playbooks/index.js';
import type { Course, GradeEntry } from '../../types/index.js';
import { DEFAULT_CUTOFFS, cutoffsFor, gradeOutlook, hasGoal, targetPct, withGoal } from '../gradePlan.js';
import { course, deliverable, student } from './fixtures.js';

const three = course({
  deliverables: [
    deliverable({ id: 'a', title: 'Assignment', weightPct: 20 }),
    deliverable({ id: 'm', weightPct: 30 }),
    deliverable({ id: 'f', title: 'Final', weightPct: 50 }),
  ],
});
const marked: GradeEntry[] = [{ deliverableId: 'a', scorePct: 60 }];

describe('gradeOutlook', () => {
  it('says what is secured, still possible, on pace, and needed', () => {
    const o = gradeOutlook(three, marked, 75);
    expect(o).toMatchObject({ gradedWeight: 20, currentPct: 60, securedPct: 12, bestPct: 92, pacePct: 60 });
    expect(o.neededPct).toBeCloseTo((75 * 100 - 20 * 60) / 80);
    // If the final is perfect, the midterm still needs (7500 - 1200 - 5000) / 30.
    expect(o.floors.m).toBeCloseTo(43.333333);
    expect(o.floors.f).toBeCloseTo(66);
  });

  it('moves what the rest needs when a mark is tried, without saving it', () => {
    const o = gradeOutlook(three, marked, 75, { m: 90 });
    expect(o.neededPct).toBeCloseTo((7500 - 1200 - 2700) / 50);
    expect(o.floors).toEqual({ f: 72 });
    expect(o.securedPct).toBe(12);
    const all = gradeOutlook(three, marked, 75, { m: 90, f: 80 });
    expect(all).toMatchObject({ neededPct: null, triedPct: 79 });
  });

  it('handles a course with nothing graded, and one with nothing weighted', () => {
    expect(gradeOutlook(three, [], 75)).toMatchObject({ currentPct: null, pacePct: null, securedPct: 0, bestPct: 100, neededPct: 75 });
    expect(gradeOutlook(course(), [], 75)).toMatchObject({ totalWeight: 0, bestPct: 0, neededPct: null, triedPct: null });
  });

  it('agrees with the grade tracker at the typical cut-offs', () => {
    const item = fc.record({ weightPct: fc.integer({ min: 0, max: 60 }), score: fc.option(fc.integer({ min: 0, max: 100 })) });
    fc.assert(
      fc.property(fc.array(item, { maxLength: 6 }), fc.constantFrom<Course['targetBand']>('A', 'B', 'C'), (items, targetBand) => {
        const c = course({ targetBand, deliverables: items.map((x, i) => deliverable({ id: `d${i}`, weightPct: x.weightPct })) });
        const grades = items.flatMap((x, i) => (x.score === null ? [] : [{ deliverableId: `d${i}`, scorePct: x.score }]));
        const o = gradeOutlook(c, grades, DEFAULT_CUTOFFS[targetBand]);
        const s = gradeStatus(c, grades);
        expect(o.currentPct).toEqual(s.currentPct);
        expect(o.gradedWeight).toEqual(s.weightDonePct);
        if (s.neededOnRemainingPct === null) expect(o.neededPct).toBeNull();
        else expect(o.neededPct).toBeCloseTo(s.neededOnRemainingPct, 4);
        expect(o.securedPct).toBeLessThanOrEqual(o.bestPct);
      }),
    );
  });
});

describe('grade goals', () => {
  it('are saved with the plan, per course', () => {
    const input = student({ courses: [three] });
    expect(hasGoal(input, 'c1')).toBe(false);
    expect(targetPct(input, three)).toBe(75);
    const next = withGoal(input, 'c1', { A: 90, B: 78, C: 65 });
    expect(hasGoal(next, 'c1')).toBe(true);
    expect(targetPct(next, three)).toBe(78);
    expect(cutoffsFor(next, 'other')).toEqual(DEFAULT_CUTOFFS);
    expect(hasGoal(input, 'c1')).toBe(false);
    expect(JSON.parse(JSON.stringify(next))).toEqual(next);
  });
});
