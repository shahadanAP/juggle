import { describe, expect, it } from 'vitest';
import type { Course, Lesson, PlannerInput } from '../../types/index.js';
import { busyTimes } from '../busy.js';
import { weeklyCapacity } from '../capacity.js';
import { classesInWeek, classesOn, classHoursInWeek, missedClasses, nextClassAfter } from '../classes.js';
import { buildWorkItems } from '../demand.js';

// Fall 2026 at UCalgary: classes Tue Sep 1 – Fri Dec 4, term break Nov 9–13, closures Sep 7, Sep 30, Oct 12.
const course: Course = {
  id: 'c1',
  code: 'FNCE 341',
  name: 'Corporate Finance',
  credits: 3,
  difficulty: 'normal',
  targetBand: 'B',
  classMeetings: [
    { day: 'MON', start: '10:00', end: '11:15' },
    { day: 'WED', start: '10:00', end: '11:15' },
  ],
  deliverables: [],
};
const base = {
  semesterStart: '2026-08-31',
  semesterEnd: '2026-12-18',
  breakWeeks: ['2026-11-09'],
  profile: { timezone: 'America/Edmonton', sleepStart: '23:00', sleepEnd: '07:00', livingTimeH: 21, socialReserveH: 7, commuteH: 5, slack: 0.1, maxFlexHoursPerDay: 6 },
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
  noClassDays: [
    { date: '2026-08-31', label: 'Before classes start' },
    { date: '2026-09-07', label: 'Labour Day' },
    { date: '2026-09-30', label: 'National Day for Truth and Reconciliation' },
    { date: '2026-10-12', label: 'Thanksgiving Day' },
  ],
} as unknown as PlannerInput;
const withCheckin = (date: string, classes: Record<string, 'went' | 'missed' | 'cancelled'>): PlannerInput => ({ ...base, checkins: [{ date, results: {}, classes }] });

describe('which classes happen', () => {
  it('skips closures, days before classes start and break weeks', () => {
    expect(classesInWeek(base, '2026-08-31').map((o) => o.date)).toEqual(['2026-09-02']); // Mon Aug 31: before classes
    expect(classesInWeek(base, '2026-09-07').map((o) => o.date)).toEqual(['2026-09-09']); // Labour Day
    expect(classesInWeek(base, '2026-09-28').map((o) => o.date)).toEqual(['2026-09-28']); // Wed Sep 30 closed
    expect(classesInWeek(base, '2026-11-09')).toEqual([]); // term break
    expect(classesInWeek(base, '2026-11-16')).toHaveLength(2);
    expect(classesOn(base, '2026-10-12')).toEqual([]);
  });

  it('frees the time of a closure and of a cancelled class', () => {
    expect(classHoursInWeek(base, '2026-10-05')).toBe(2.5);
    expect(classHoursInWeek(base, '2026-10-12')).toBe(1.25); // Thanksgiving Monday
    const cancelled = withCheckin('2026-10-21', { 'c1@10:00': 'cancelled' });
    expect(classHoursInWeek(cancelled, '2026-10-19')).toBe(1.25);
    expect(weeklyCapacity(cancelled, '2026-10-19')).toBeCloseTo(weeklyCapacity(base, '2026-10-19') + 1.25 * 0.9, 1);
    const busyOct21 = (input: PlannerInput) => busyTimes(input, '2026-10-21', '2026-10-21').length;
    expect(busyOct21(cancelled)).toBe(busyOct21(base) - 1);
    // The check-in form still lists it, so the answer can be changed back.
    expect(classesOn(cancelled, '2026-10-21')).toEqual([]);
    expect(classesOn(cancelled, '2026-10-21', { withCancelled: true })).toHaveLength(1);
  });
});

describe('a missed class', () => {
  it('becomes catch-up before the next class, at least 3 days on', () => {
    // Missed Mon Oct 19: next class Wed Oct 21 is too soon, so catch up by Thu Oct 22.
    expect(missedClasses(withCheckin('2026-10-19', { 'c1@10:00': 'missed' }))).toMatchObject([{ date: '2026-10-19', dueDate: '2026-10-22', hours: 1.25 }]);
    // Missed Wed Oct 7: next class is Wed Oct 14, since Mon Oct 12 is Thanksgiving.
    expect(nextClassAfter(base, course, '2026-10-07')).toBe('2026-10-14');
    expect(missedClasses(withCheckin('2026-10-07', { 'c1@10:00': 'missed' }))[0].dueDate).toBe('2026-10-14');
    // Went or cancelled: nothing to catch up.
    expect(missedClasses(withCheckin('2026-10-19', { 'c1@10:00': 'went' }))).toEqual([]);
  });

  it('is planned as that course weekly work, named after the week lecture when there is one', () => {
    const missed = withCheckin('2026-10-19', { 'c1@10:00': 'missed' });
    const items = buildWorkItems(missed).filter((w) => w.taskId.includes('catchup'));
    expect(items).toMatchObject([{ taskId: 'upkeep:c1:catchup-2026-10-19-1000', kind: 'upkeep', label: 'FNCE 341 catch-up: Mon class', hours: 1.25, dueDate: '2026-10-22' }]);
    expect(items[0].days.reduce((h, d) => h + d.hours, 0)).toBeCloseTo(1.25);
    const lesson: Lesson = { id: 'l', courseId: 'c1', title: 'Lecture 7: Options', module: '', week: '2026-10-19', kind: 'slides', pages: 30, words: 2000, level: 3, hours: 2, reasons: [], topics: [], approach: null, sessions: [], status: 'planned' };
    const named = buildWorkItems({ ...missed, lessons: [lesson] }).find((w) => w.taskId.includes('catchup'));
    expect(named?.label).toBe('FNCE 341 catch-up: Lecture 7: Options');
  });
});
