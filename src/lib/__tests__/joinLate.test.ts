import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types';
import { pastItems, settlePast, termProgress } from '../joinLate';

const item = (id: string, due: string | null, status = 'scheduled') => ({ id, courseId: 'c', title: id, type: 'assignment', due, weightPct: 5, status });
const input = {
  grades: [{ deliverableId: 'graded', scorePct: 80 }],
  courses: [{ id: 'c', code: 'DATA 999', deliverables: [item('a', '2026-09-20T05:59:00Z'), item('owed', '2026-11-28T06:59:00Z'), item('graded', '2026-10-01T05:59:00Z'), item('done', '2026-10-01T05:59:00Z', 'done'), item('tba', null, 'TBA'), item('next', '2026-12-04T06:59:00Z')] }],
} as unknown as PlannerInput;
const NOW = '2026-11-30T18:00:00Z';

describe('joining part-way through the term', () => {
  it('knows the week of the term', () => {
    const term = { start: '2026-08-31', end: '2026-12-18' };
    expect(termProgress(term, '2026-11-30')).toEqual({ week: 14, weeks: 16 });
    expect(termProgress(term, '2026-08-01').week).toBe(1);
    expect(termProgress(term, '2027-02-01').week).toBe(16);
  });

  it('settles what is already past, and keeps what is still owed, ahead or undated', () => {
    expect(pastItems(input, NOW).map((p) => p.item.id)).toEqual(['a', 'owed']);
    const next = settlePast(input, NOW, new Set(['owed']));
    expect(next.courses[0].deliverables.map((d) => `${d.id}:${d.status}`)).toEqual(['a:done', 'owed:scheduled', 'graded:scheduled', 'done:done', 'tba:TBA', 'next:scheduled']);
    expect(settlePast(next, NOW, new Set(['owed']))).toBe(next);
  });
});
