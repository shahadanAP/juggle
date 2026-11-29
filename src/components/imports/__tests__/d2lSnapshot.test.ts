import { describe, expect, it } from 'vitest';
import type { Course, D2lSnapshot } from '../../../types';
import { coursesFromCalendar } from '../d2lCourses';
import { readCalendar } from '../d2lModel';
import { courseLocation, eventsFromSnapshot, snapshotCounts } from '../d2lSnapshot';

const TZ = 'America/Edmonton';
const snapshot: D2lSnapshot = {
  version: 1,
  host: 'd2l.example.ca',
  readAt: '2026-11-28T18:00:00.000Z',
  api: { lp: '1.47', le: '1.82' },
  courses: [
    { orgUnitId: 101, code: 'X101', name: 'ABCD 511 L01 - (Fall 2026) - Example Course', start: null, end: null },
    { orgUnitId: 102, code: 'EFGH302L01_F2026', name: 'Other Course', start: null, end: null },
    { orgUnitId: 103, code: 'SANDBOX', name: 'Study skills sandbox', start: null, end: null },
  ],
  items: [
    { orgUnitId: 101, source: 'dropbox', id: 'dropbox:7', title: 'Assignment 1', due: '2026-12-04T05:59:00.000Z' },
    { orgUnitId: 101, source: 'quiz', id: 'quiz:3', title: 'Quiz 2', due: '2026-12-02T23:00:00.000Z' },
    { orgUnitId: 101, source: 'dropbox', id: 'dropbox:9', title: 'Reflection', due: null },
    { orgUnitId: 102, source: 'calendar', id: 'calendar:52', title: 'Final exam', due: '2026-12-15T18:00:00.000Z' },
    { orgUnitId: 103, source: 'dropbox', id: 'dropbox:1', title: 'Practice upload', due: '2026-12-01T18:00:00.000Z' },
  ],
  skipped: [],
};
const course = (id: string, code: string, deliverables: Course['deliverables'] = []): Course => ({
  id,
  code,
  name: code,
  credits: 3,
  difficulty: 'normal',
  targetBand: 'B',
  classMeetings: [],
  deliverables,
});

describe('eventsFromSnapshot', () => {
  it('names each course the way the D2L feed does', () => {
    expect(courseLocation(snapshot.courses[0])).toBe('ABCD 511 L01 - (Fall 2026) - Example Course');
    expect(courseLocation(snapshot.courses[1])).toBe('EFGH 302 - Other Course');
    expect(courseLocation(snapshot.courses[2])).toBe('Study skills sandbox');
  });

  it('turns dated items into "- Due" events and counts the undated ones', () => {
    const { events, undated } = eventsFromSnapshot(snapshot);
    expect(undated).toBe(1);
    expect(events[0]).toEqual({
      uid: 'dropbox:7',
      title: 'Assignment 1 - Due',
      start: '2026-12-04T05:59:00.000Z',
      end: '2026-12-04T05:59:00.000Z',
      location: 'ABCD 511 L01 - (Fall 2026) - Example Course',
    });
    expect(snapshotCounts(snapshot)).toEqual({ courses: 3, due: 4 });
  });

  it('matches courses like the feed, and leaves items already in the plan unticked', () => {
    const courses = [
      course('c1', 'ABCD 511', [{ id: 'x', courseId: 'c1', title: 'Quiz 2', type: 'quiz', due: '2026-12-02T23:00:00Z', weightPct: 5, status: 'scheduled' }]),
      course('c2', 'EFGH 302'),
    ];
    const read = readCalendar(eventsFromSnapshot(snapshot).events, { courses }, TZ, '2026-11-28');
    expect(read.total).toBe(4);
    expect(read.unmatched).toEqual(['Practice upload - Due']);
    const byTitle = Object.fromEntries(read.rows.map((r) => [r.title, r]));
    expect(byTitle['Assignment 1']).toMatchObject({ courseId: 'c1', include: true, dueDate: '2026-12-03' }); // 23:59 or 22:59 local, with old or new Alberta zone data
    expect(byTitle['Quiz 2']).toMatchObject({ include: false });
    expect(byTitle['Quiz 2'].note).toMatch(/Already in your plan/);
    expect(byTitle['Final exam']).toMatchObject({ courseId: 'c2', type: 'final', include: true });
  });

  it("sets up the term's courses from it", () => {
    const found = coursesFromCalendar(eventsFromSnapshot(snapshot).events, { start: '2026-09-02', end: '2026-12-22' }, TZ);
    expect(found.courses.map((c) => [c.code, c.name, c.due])).toEqual([
      ['ABCD 511', 'Example Course', 2],
      ['EFGH 302', 'Other Course', 1],
    ]);
  });
});
