import { describe, expect, it } from 'vitest';
import { tryCourses, withCandidates } from '../trialCourse';
import { student } from './fixtures';

describe('tryCourses', () => {
  it('adds work and class time without changing the input', () => {
    const input = student();
    const copy = JSON.stringify(input);
    const trial = tryCourses(input, [{ code: 'abcd 201', credits: 3, difficulty: 'hard' }]);
    expect(JSON.stringify(input)).toBe(copy);
    expect(trial.after).toHaveLength(trial.before.length);
    const demand = (l: typeof trial.before) => l.reduce((s, w) => s + w.demandH, 0);
    const capacity = (l: typeof trial.before) => l.reduce((s, w) => s + w.capacityH, 0);
    expect(demand(trial.after)).toBeGreaterThan(demand(trial.before));
    expect(capacity(trial.after)).toBeLessThan(capacity(trial.before));
    expect(trial.overloadedAfter).toBeGreaterThanOrEqual(trial.overloadedBefore);
  });
  it('names the course and gives it a typical term', () => {
    const next = withCandidates(student(), [{ code: ' abcd 201 ', credits: 4, difficulty: 'normal' }, { code: '', credits: 3, difficulty: 'easy' }]);
    const added = next.courses.slice(-2);
    expect(added[0].code).toBe('ABCD 201');
    expect(added[1].code).toBe('COURSE 2');
    expect(added[0].deliverables.map((d) => d.type)).toEqual(['assignment', 'assignment', 'midterm', 'assignment', 'final']);
    expect(added[0].deliverables.reduce((s, d) => s + d.weightPct, 0)).toBe(100);
    expect(added[0].deliverables.every((d) => d.due && d.due > next.semesterStart)).toBe(true);
  });
  it('is the same with nothing to try', () => {
    const t = tryCourses(student(), []);
    expect(t.after).toEqual(t.before);
  });
});
