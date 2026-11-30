import { describe, expect, it } from 'vitest';
import type { D2lSnapshot } from '../../../types';
import { termFromSnapshot } from '../d2lSemester';

const course = (id: number, start: string | null, end: string | null = null) => ({ orgUnitId: id, code: `C${id}`, name: `ABCD ${500 + id}`, start, end });
const snap = (courses: D2lSnapshot['courses']): D2lSnapshot => ({ version: 1, host: 'd2l.example.ca', readAt: '2026-11-29T00:00:00Z', api: { lp: '1', le: '1' }, courses, items: [], skipped: [] });

describe('termFromSnapshot', () => {
  it('stays with the running term for a student joining late, and moves on in its last week', () => {
    const both = snap([course(1, '2026-09-02T06:00:00Z'), course(2, '2027-01-11T07:00:00Z')]);
    expect(termFromSnapshot(both, '2026-11-30')?.label).toBe('Fall 2026');
    expect(termFromSnapshot(both, '2026-12-14')?.label).toBe('Winter 2027');
  });

  it('reads the term from the course name when D2L gives no dates', () => {
    expect(termFromSnapshot(snap([{ ...course(1, null), name: 'DATA 305 L01 - (Fall 2026) - Statistics' }]), '2026-11-30')?.label).toBe('Fall 2026');
  });

  it('otherwise picks the open term with the most courses, and gives up on undated courses', () => {
    expect(termFromSnapshot(snap([course(1, '2026-09-02T06:00:00Z'), course(2, null, '2026-12-20T06:00:00Z')]), '2026-11-29')?.label).toBe('Fall 2026');
    expect(termFromSnapshot(snap([course(1, null)]), '2026-11-29')).toBeNull();
  });
});
