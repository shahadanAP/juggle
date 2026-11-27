import { describe, expect, it } from 'vitest';
import { computeWeeklyLoad } from '../../../logic/load';
import { testInput } from '../../week/__tests__/weekFixture';
import { buildSemester } from '../semesterModel';

const base = testInput();
const input = {
  ...base,
  courses: base.courses.map((c, i) => i > 0 ? c : {
    ...c,
    deliverables: [
      { id: 'm', courseId: c.id, title: 'Midterm', type: 'midterm' as const, due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' as const },
      { id: 'p', courseId: c.id, title: 'Project', type: 'project' as const, due: null, weightPct: 20, status: 'TBA' as const },
    ],
  }),
  applications: [{ id: 'x', company: 'ATB', role: 'Analyst', deadline: '2026-10-23T18:00:00Z', hours: 4, stage: 'researching' as const }],
};
const weeks = computeWeeklyLoad(input);
const semester = buildSemester(input, weeks, '2026-10-19');

describe('buildSemester', () => {
  it('says how full the whole term is, from the forecast', () => {
    const sum = (key: 'demandH' | 'capacityH') => weeks.reduce((a, w) => a + w[key], 0);
    expect(semester.fullness).toBeCloseTo(sum('demandH') / sum('capacityH'), 5);
    expect(semester.weeks.map((w) => w.weekStart)).toEqual(weeks.map((w) => w.weekStart));
  });

  it('puts exams and applications in their week', () => {
    const week = (start: string) => semester.weeks.find((w) => w.weekStart === start)!;
    expect(week('2026-10-26')).toMatchObject({ exams: 1, due: [{ kind: 'exam', title: 'Midterm', date: '2026-10-30' }] });
    expect(week('2026-10-19')).toMatchObject({ exams: 0, timing: 'current', due: [{ kind: 'application', code: 'ATB', done: false }] });
  });

  it('counts the graded items that have no date yet', () => {
    expect(semester.undated).toBe(1);
    expect(semester.weeks.flatMap((w) => w.due).some((d) => d.id === 'p')).toBe(false);
  });
});
