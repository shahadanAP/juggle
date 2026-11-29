import { describe, expect, it } from 'vitest';
import { buildAhead } from '../aheadModel';
import { testInput } from '../../week/__tests__/weekFixture';

describe('buildAhead', () => {
  it('groups dated deliverables and live applications by month, with prep hours attached', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' },
      { id: 'a1', courseId: 'c1', title: 'Assignment 1', type: 'assignment', due: '2026-11-05T18:00:00Z', weightPct: 15, status: 'scheduled' },
    ];
    input.applications = [{ id: 'app1', company: 'Acme', role: 'Analyst', deadline: '2026-11-10T18:00:00Z', hours: 2.5, stage: 'researching' }];
    const months = buildAhead(input);
    expect(months.map((m) => m.key)).toEqual(['2026-10', '2026-11']);
    expect(months[0].items).toHaveLength(1);
    expect(months[0].items[0].kind).toBe('exam');
    expect(months[0].hours).toBeGreaterThan(0);
    expect(months[1].items).toHaveLength(2);
  });

  it('leaves out undated and TBA deliverables, and rejected applications', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'd1', courseId: 'c1', title: 'TBA quiz', type: 'quiz', due: null, weightPct: 5, status: 'TBA' },
    ];
    input.applications = [{ id: 'app1', company: 'Acme', role: 'Analyst', deadline: '2026-11-10T18:00:00Z', hours: 2.5, stage: 'rejected' }];
    expect(buildAhead(input)).toEqual([]);
  });

  it('keeps a done deliverable in the list rather than hiding it', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'd1', courseId: 'c1', title: 'Quiz 1', type: 'quiz', due: '2026-10-01T18:00:00Z', weightPct: 5, status: 'done' },
    ];
    const months = buildAhead(input);
    expect(months[0].items[0].done).toBe(true);
  });
});
