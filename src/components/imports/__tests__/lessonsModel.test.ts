import { describe, expect, it } from 'vitest';
import type { Course, D2lSnapshot, Lesson, PlannerInput } from '../../../types';
import { addLessons, clampWeek, defaultPicks, defaultWeek, fileChoices, lessonFromText, matchCourse, mondayOf, withHours } from '../lessonsModel';

const TZ = 'America/Edmonton';
const course = (id: string, code: string): Course => ({ id, code, name: code, credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] });
const input = {
  semesterStart: '2026-09-07',
  semesterEnd: '2026-12-11',
  courses: [course('c1', 'ABCD 511'), course('c2', 'EFGH 302')],
  lessons: [] as Lesson[],
} as unknown as PlannerInput;

const file = (orgUnitId: number, topicId: number, title: string, available: string | null, modified: string | null = null) => ({ orgUnitId, topicId, title, module: 'Week', available, modified });
const snapshot: D2lSnapshot = {
  version: 1,
  host: 'd2l.example.ca',
  readAt: '2026-11-28T18:00:00.000Z',
  api: { lp: '1', le: '1' },
  courses: [
    { orgUnitId: 101, code: 'X', name: 'ABCD 511 L01 - (Fall 2026) - Example', start: null, end: null },
    { orgUnitId: 102, code: 'EFGH302L01_F2026', name: 'Other', start: null, end: null },
    { orgUnitId: 103, code: 'SANDBOX', name: 'Writing help', start: null, end: null },
  ],
  items: [],
  files: [
    file(101, 1, 'Lecture 1', '2026-09-08T06:00:00Z'),
    file(101, 2, 'Lecture 12', '2026-12-01T06:00:00Z'),
    file(101, 3, 'Undated', null, '2026-12-03T17:00:00Z'),
    file(102, 4, 'Reading', null, null),
    file(103, 5, 'Guide', null),
  ],
  skipped: [],
};

describe('which course and week', () => {
  it('matches D2L courses to Juggle courses by code', () => {
    expect(matchCourse(snapshot.courses[0], input.courses)?.id).toBe('c1');
    expect(matchCourse(snapshot.courses[1], input.courses)?.id).toBe('c2');
    expect(matchCourse(snapshot.courses[2], input.courses)).toBeNull();
  });

  it('studies a file the week it opens, else the week it changed, inside the term', () => {
    expect(mondayOf('2026-12-03T17:00:00Z', TZ)).toBe('2026-11-30');
    expect(defaultWeek(snapshot.files![1], input, TZ, '2026-11-28')).toBe('2026-11-30');
    expect(defaultWeek(snapshot.files![2], input, TZ, '2026-11-28')).toBe('2026-11-30');
    expect(defaultWeek(snapshot.files![3], input, TZ, '2026-11-28')).toBe('2026-11-23');
    expect(clampWeek('2027-01-04', input, TZ)).toBe('2026-12-07');
    expect(clampWeek('2026-08-03', input, TZ)).toBe('2026-09-07');
  });

  it('groups files by course, flags old weeks and ones already added, and ticks only new ones', () => {
    const plan = { ...input, lessons: [{ id: 'd2l:101:2' } as Lesson] };
    const choices = fileChoices(snapshot, plan, TZ, '2026-11-28');
    expect(choices.groups.map((g) => [g.course.code, g.files.map((f) => f.file.title)])).toEqual([
      ['ABCD 511', ['Lecture 1', 'Lecture 12', 'Undated']],
      ['EFGH 302', ['Reading']],
    ]);
    expect(choices.unmatched).toEqual([{ name: 'Writing help', count: 1 }]);
    const l1 = choices.groups[0].files[0];
    expect(l1).toMatchObject({ past: true, already: false });
    expect(choices.groups[0].files[1]).toMatchObject({ already: true });
    expect([...defaultPicks(choices)].sort()).toEqual(['d2l:101:3', 'd2l:102:4']);
  });
});

describe('lessons', () => {
  const base = { id: 'd2l:101:2', courseId: 'c1', title: 'Lecture 12', module: 'Week 12', week: '2026-11-30' };
  const slides = Array.from({ length: 30 }, (_, i) => `Slide ${i}\nDemand curves shift when income changes`);

  it('turns a read PDF into a lesson with a level, hours and study steps', () => {
    const { lesson, excerpt } = lessonFromText(base, slides, 30);
    expect(lesson).toMatchObject({ ...base, kind: 'slides', pages: 30, status: 'planned', topics: [], approach: null });
    expect(lesson.hours).toBeGreaterThan(0);
    expect(lesson.sessions.reduce((m, s) => m + s.minutes, 0)).toBe(Math.round(lesson.hours * 60));
    expect(excerpt.startsWith('Slide 0')).toBe(true);
  });

  it('rescales the study steps when the hours change', () => {
    const { lesson } = lessonFromText(base, slides, 30);
    const more = withHours(lesson, 3);
    expect(more.hours).toBe(3);
    expect(more.sessions.reduce((m, s) => m + s.minutes, 0)).toBe(180);
    expect(withHours(lesson, 0).hours).toBe(0.25);
  });

  it('adds lessons, replacing one read again', () => {
    const { lesson } = lessonFromText(base, slides, 30);
    const once = addLessons(input, [lesson]);
    const twice = addLessons(once, [{ ...lesson, hours: 4 }]);
    expect(twice.lessons).toHaveLength(1);
    expect(twice.lessons?.[0].hours).toBe(4);
  });
});
