import { describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { mergeOutline } from '../../onboarding/outlines';
import { withRechecked } from '../recheckModel';

describe('checking outlines again', () => {
  const base = testInput();
  const course = { ...base.courses[0], id: 'c1', deliverables: [{ id: 'q2', courseId: 'c1', title: 'Lab Quiz 2', type: 'quiz' as const, due: '2026-11-03T18:50:00Z', weightPct: 10, status: 'scheduled' as const }] };
  const input = { ...base, courses: [course] };
  const items = [
    { title: 'Lab Quiz 2', type: 'quiz' as const, due: '2026-11-03T18:50:00Z', tba: false, weightPct: 10 },
    { title: 'Lab Quiz 3', type: 'quiz' as const, due: '2026-12-01T18:50:00Z', tba: false, weightPct: 0 },
    { title: 'Assignment 1', type: 'assignment' as const, due: '2026-09-19T05:59:00Z', tba: false, weightPct: 5 },
    { title: 'Essay', type: 'assignment' as const, due: '2026-12-03T05:59:00Z', tba: false, weightPct: 5 },
  ];
  const merged = mergeOutline(course, items, 'America/Edmonton');
  const checked = [{ courseId: 'c1', code: 'X', items, added: merged.added, weighted: 0 }];

  it('adds what the plan is missing (past work as done), leaves out what was unticked, and twice changes nothing', () => {
    const essay = merged.added.find((d) => d.title === 'Essay');
    const next = withRechecked(input, checked, new Set([essay?.id ?? '']), '2026-11-30T18:00:00Z');
    expect(next.courses[0].deliverables.map((d) => [d.title, d.status])).toEqual([['Lab Quiz 2', 'scheduled'], ['Lab Quiz 3', 'scheduled'], ['Assignment 1', 'done']]);
    expect(mergeOutline(next.courses[0], items.slice(0, 3), 'America/Edmonton').added).toEqual([]);
  });
});
