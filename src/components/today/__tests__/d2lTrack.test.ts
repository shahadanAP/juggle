import { describe, expect, it } from 'vitest';
import type { Course, D2lSnapshot, Deliverable, PlannerInput } from '../../../types';
import { d2lTrack, markDone } from '../d2lTrack';

const TZ = 'America/Edmonton';
const NOW = Date.parse('2026-11-28T18:00:00Z');
const d = (id: string, title: string, due: string, status: Deliverable['status'] = 'scheduled'): Deliverable => ({ id, courseId: 'c1', title, type: 'assignment', due, weightPct: 10, status });
const course: Course = {
  id: 'c1',
  code: 'FNCE 341',
  name: 'Corporate Finance',
  credits: 3,
  difficulty: 'normal',
  targetBand: 'B',
  classMeetings: [],
  deliverables: [
    d('d2l:dropbox:7', 'Problem Set 5', '2026-12-04T06:59:00Z'), // imported from D2L
    d('syl-1', 'Case 3', '2026-11-25T06:59:00Z'), // from the syllabus, same assignment
    d('syl-2', 'Reflection', '2026-11-20T06:59:00Z', 'done'),
    d('syl-3', 'Essay draft', '2026-12-10T06:59:00Z'),
  ],
};
const input = { courses: [course] } as unknown as PlannerInput;
const item = (id: string, title: string, due: string | null, submittedAt?: string | null) => ({
  orgUnitId: 101,
  source: 'dropbox' as const,
  id,
  title,
  due,
  ...(submittedAt === undefined ? {} : { submittedAt }),
});
const snapshot: D2lSnapshot = {
  version: 1,
  host: 'd2l.example.ca',
  readAt: '2026-11-28T17:00:00Z',
  api: { lp: '1', le: '1' },
  courses: [{ orgUnitId: 101, code: 'X', name: 'FNCE 341 L01 - (Fall 2026) - Corporate Finance', start: null, end: null }],
  items: [
    item('dropbox:7', 'Problem Set 5', '2026-12-04T06:59:00Z', '2026-11-27T21:30:00Z'),
    item('dropbox:8', 'Case 3', '2026-11-25T06:59:00Z', null),
    item('dropbox:9', 'Reflection', '2026-11-20T06:59:00Z', '2026-11-19T10:00:00Z'),
    item('dropbox:10', 'Essay draft', '2026-12-10T06:59:00Z', null), // not due yet: fine
    item('dropbox:11', 'Lab on paper', '2026-11-21T06:59:00Z'), // not checked
    { orgUnitId: 101, source: 'quiz', id: 'quiz:3', title: 'Quiz 2', due: '2026-11-20T06:59:00Z' },
  ],
  skipped: [],
};

describe('d2lTrack', () => {
  it('finds hand-ins the plan still has open, and past-due ones with no hand-in', () => {
    const t = d2lTrack(snapshot, input, TZ, NOW);
    expect(t.handedIn.map((i) => [i.deliverable.id, i.submittedAt])).toEqual([['d2l:dropbox:7', '2026-11-27T21:30:00Z']]);
    expect(t.missing.map((i) => i.deliverable.id)).toEqual(['syl-1']); // matched by title and day
  });

  it('skips what was already answered', () => {
    const first = d2lTrack(snapshot, input, TZ, NOW);
    const again = d2lTrack(snapshot, input, TZ, NOW, new Set([first.handedIn[0].key, first.missing[0].key]));
    expect(again).toEqual({ handedIn: [], missing: [] });
  });

  it('marks items done and leaves the rest', () => {
    const next = markDone(input, new Set(['d2l:dropbox:7']));
    expect(next.courses[0].deliverables.map((x) => [x.id, x.status])).toEqual([
      ['d2l:dropbox:7', 'done'],
      ['syl-1', 'scheduled'],
      ['syl-2', 'done'],
      ['syl-3', 'scheduled'],
    ]);
    expect(d2lTrack(snapshot, next, TZ, NOW).handedIn).toEqual([]);
  });
});
