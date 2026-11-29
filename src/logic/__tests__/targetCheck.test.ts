import { describe, expect, it } from 'vitest';
import type { Course, GradeEntry } from '../../types/index.js';
import { targetCheck } from '../gradePlan.js';

const course = (band: Course['targetBand']): Course =>
  ({
    id: 'c',
    code: 'X 1',
    name: 'X',
    credits: 3,
    difficulty: 'normal',
    targetBand: band,
    classMeetings: [],
    deliverables: [
      { id: 'a', courseId: 'c', title: 'A1', type: 'assignment', due: null, weightPct: 30, status: 'scheduled' },
      { id: 'm', courseId: 'c', title: 'Mid', type: 'midterm', due: null, weightPct: 30, status: 'scheduled' },
      { id: 'f', courseId: 'c', title: 'Final', type: 'final', due: null, weightPct: 40, status: 'scheduled' },
    ],
  }) as Course;
const g = (id: string, scorePct: number): GradeEntry => ({ deliverableId: id, scorePct });

describe('targetCheck', () => {
  it('is reachable before any mark, with no suggestion', () => {
    const c = targetCheck(course('A'), []);
    expect(c.verdict).toBe('reachable');
    expect(c.suggest).toBeNull();
  });

  it('says out of reach when even 100 on the rest falls short, and suggests the best band still possible', () => {
    // 50% on 60% of the weight: best = 15 + 15 + 40 = 70, under A and B but over C.
    const c = targetCheck(course('A'), [g('a', 50), g('m', 50)]);
    expect(c.bestPct).toBe(70);
    expect(c.verdict).toBe('out-of-reach');
    expect(c.suggest).toEqual({ band: 'C', pct: 65, why: 'lower' });
  });

  it('is on track when the current pace clears the target, and suggests a higher band the pace clears', () => {
    const c = targetCheck(course('B'), [g('a', 90), g('m', 88)]);
    expect(c.verdict).toBe('on-track');
    expect(c.suggest).toEqual({ band: 'A', pct: 85, why: 'higher' });
  });

  it('is secured when 0 on the rest still reaches it', () => {
    const c = targetCheck(course('C'), [g('a', 100), g('m', 100)]);
    expect(c.securedPct).toBe(60);
    expect(c.verdict).toBe('on-track');
    expect(targetCheck(course('C'), [g('a', 100), g('m', 100), g('f', 20)]).verdict).toBe('secured');
  });
});

import { bandOfLetter, DEFAULT_SCALE, letterCheck, validScale } from '../gradePlan.js';

describe('letter scale', () => {
  it('maps letters to the planner bands', () => {
    expect(['A+', 'A-', 'B+', 'C-', 'D'].map(bandOfLetter)).toEqual(['A', 'A', 'B', 'C', 'C']);
  });
  it('checks a scale is strictly falling with unique letters', () => {
    expect(validScale(DEFAULT_SCALE)).toBe(true);
    expect(validScale([{ letter: 'A', min: 80 }, { letter: 'B', min: 85 }])).toBe(false);
    expect(validScale([{ letter: 'A', min: 80 }, { letter: 'A', min: 70 }])).toBe(false);
  });
  it('suggests the highest letter still possible, on the course’s own scale', () => {
    const c = letterCheck(course('A'), [g('a', 50), g('m', 50)], DEFAULT_SCALE, { letter: 'A', min: 90 });
    expect(c.verdict).toBe('out-of-reach');
    expect(c.suggest).toEqual({ letter: 'B-', pct: 70, why: 'lower' });
  });
});
