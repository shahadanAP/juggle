import { describe, expect, it } from 'vitest';
import type { Course, Lesson, PlannerInput } from '../../types/index.js';
import { buildWorkItems, upkeepHours, weeklyStudyHours, weeklyStudyLabel } from '../demand.js';

const course: Course = { id: 'c1', code: 'ABCD 511', name: 'Example', credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] };
const input = {
  semesterStart: '2026-09-07',
  semesterEnd: '2026-12-11',
  breakWeeks: [],
  profile: { timezone: 'America/Edmonton' },
  goals: [],
  courses: [course],
  shiftPatterns: [],
  shifts: [],
  protectedBlocks: [],
  applications: [],
  oneOffEvents: [],
  checkins: [],
  weeklyReviews: [],
  pace: {},
  grades: [],
} as unknown as PlannerInput;

const lesson = (id: string, hours: number, extra: Partial<Lesson> = {}): Lesson => ({
  id,
  courseId: 'c1',
  title: `Lecture ${id}`,
  module: '',
  week: '2026-11-30',
  kind: 'slides',
  pages: 40,
  words: 3000,
  level: 3,
  hours,
  reasons: [],
  topics: [],
  approach: null,
  sessions: [],
  status: 'planned',
  ...extra,
});

describe('lessons in the weekly study time', () => {
  it('a week with heavy lessons gets their hours, named after them', () => {
    const plan = { ...input, lessons: [lesson('7', 2.5), lesson('8', 1.5), lesson('9', 3, { week: '2026-12-07' }), lesson('x', 9, { status: 'done' })] };
    expect(weeklyStudyHours(plan, course, '2026-11-30')).toBe(4);
    expect(weeklyStudyLabel(plan, course, '2026-11-30')).toBe('ABCD 511 study: Lecture 7 + 1 more');
    expect(weeklyStudyLabel(plan, course, '2026-11-23')).toBe('ABCD 511 weekly coursework');
  });

  it('never gives less than the usual weekly study', () => {
    const usual = upkeepHours(input, course, '2026-11-30');
    expect(weeklyStudyHours({ ...input, lessons: [lesson('1', 0.25)] }, course, '2026-11-30')).toBe(usual);
  });

  it('uses the learned pace, and plans without lessons as before', () => {
    expect(weeklyStudyHours({ ...input, pace: { upkeep: 1.5 }, lessons: [lesson('7', 4)] }, course, '2026-11-30')).toBe(6);
    const before = buildWorkItems(input).find((w) => w.taskId === 'upkeep:c1:2026-11-30');
    const after = buildWorkItems({ ...input, lessons: [] }).find((w) => w.taskId === 'upkeep:c1:2026-11-30');
    expect(after).toEqual(before);
  });
});
