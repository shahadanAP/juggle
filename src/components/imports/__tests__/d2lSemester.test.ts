import { describe, expect, it } from 'vitest';
import type { D2lSnapshot } from '../../../types';
import { termFromSnapshot } from '../d2lSemester';

const course = (id: number, start: string | null, end: string | null = null) => ({ orgUnitId: id, code: `C${id}`, name: `ABCD ${500 + id}`, start, end });
const snap = (courses: D2lSnapshot['courses']): D2lSnapshot => ({ version: 1, host: 'd2l.example.ca', readAt: '2026-11-29T00:00:00Z', api: { lp: '1', le: '1' }, courses, items: [], skipped: [] });

describe('termFromSnapshot', () => {
  it("picks the term Juggle would suggest when the student has courses in it (Winter in late November)", () => {
    const t = termFromSnapshot(snap([course(1, '2026-09-02T06:00:00Z'), course(2, '2027-01-11T07:00:00Z')]), '2026-11-29');
    expect(t?.label).toBe('Winter 2027');
  });

  it('otherwise picks the open term with the most courses, and gives up on undated courses', () => {
    expect(termFromSnapshot(snap([course(1, '2026-09-02T06:00:00Z'), course(2, null, '2026-12-20T06:00:00Z')]), '2026-11-29')?.label).toBe('Fall 2026');
    expect(termFromSnapshot(snap([course(1, null)]), '2026-11-29')).toBeNull();
  });
});
