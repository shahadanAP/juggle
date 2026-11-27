import { describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import type { ScheduleResult } from '../../../types';
import { insights } from '../insightsModel';

const tz = 'America/Edmonton';
const NOW = '2026-10-21T18:00:00Z'; // Wed noon

function student() {
  const input = testInput();
  input.courses[0].deliverables = [{ id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' }];
  input.checkins = [
    { date: '2026-10-19', results: { 'prep:mid#1': 'not_done', 'prep:mid#2': 'partly', 'app:x#1': 'done' } },
    { date: '2026-10-20', results: { 'app:y#1': 'done', 'app:z#1': 'done' } },
  ];
  return input;
}
const schedule: ScheduleResult = {
  blocks: [
    { id: 'prep:mid#3', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study', start: '2026-10-22T18:00:00Z', end: '2026-10-22T21:00:00Z', pinned: false, done: false },
    { id: 'prep:mid#4', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study', start: '2026-10-23T18:00:00Z', end: '2026-10-23T19:00:00Z', pinned: false, done: false },
  ],
  unplaced: [{ taskId: 'prep:mid', title: 'Midterm prep', hours: 2, reason: '' }],
  options: [],
};

describe('insights', () => {
  it('measures follow-through from recent check-ins, partly counting half', () => {
    const { follow } = insights(student(), schedule, NOW, tz);
    expect(follow).toEqual({ answered: 5, rate: 3.5 / 5 });
  });

  it('names the course whose sessions slip most', () => {
    const { slip } = insights(student(), schedule, NOW, tz);
    expect(slip?.course.code).toBe('FNCE 341');
    expect(slip?.rate).toBe(0.25);
  });

  it('projects the next test at the current pace, with what does not fit yet', () => {
    const { projection } = insights(student(), schedule, NOW, tz);
    expect(projection).toMatchObject({ title: 'FNCE 341 Midterm', plannedHours: 4, missingHours: 2 });
    expect(projection?.atPaceHours).toBeCloseTo(2.8);
  });

  it('says nothing about follow-through before any check-in', () => {
    const input = student();
    input.checkins = [];
    expect(insights(input, schedule, NOW, tz).follow).toBeNull();
    expect(insights(input, schedule, NOW, tz).projection?.atPaceHours).toBe(4);
  });
});
