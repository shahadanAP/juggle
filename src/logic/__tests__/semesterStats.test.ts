import { describe, expect, it } from 'vitest';
import { dayAdherence, projectByCourse, projectCapacity, projectSemester, termAdherence, termIsOver } from '../semesterStats.js';
import { testInput } from '../../components/week/__tests__/weekFixture.js';
import { GYM_ID } from '../habits.js';
import { termWeeks } from '../time.js';

describe('projectSemester', () => {
  it('adds every item once, by kind, and never invents a number', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'a1', courseId: 'c1', title: 'Assignment 1', type: 'assignment', due: '2026-10-05T18:00:00Z', weightPct: 15, status: 'scheduled' },
    ];
    input.applications = [
      { id: 'app1', company: 'Acme', role: 'Analyst', deadline: '2026-10-10T18:00:00Z', hours: 2.5, stage: 'researching' },
    ];
    const projection = projectSemester(input);
    expect(projection.prep).toBeGreaterThan(0);
    expect(projection.upkeep).toBeGreaterThan(0);
    expect(projection.application).toBeGreaterThan(0);
    expect(projection.applicationCount).toBe(1);
    expect(projection.totalWorkH).toBeCloseTo(projection.prep + projection.upkeep + projection.application + projection.buffer, 5);
    // Personal hours scale with the number of weeks in the term, from the profile only.
    const weeks = (Date.parse(input.semesterEnd) - Date.parse(input.semesterStart)) / (7 * 86_400_000);
    expect(projection.personal.sleep).toBeGreaterThan(weeks * 7 * 7); // at least 7h/night-ish lower bound
    expect(projection.personal.living).toBeGreaterThan(0);
  });

  it('has no application hours or count when there are no applications', () => {
    const input = testInput();
    input.applications = [];
    const projection = projectSemester(input);
    expect(projection.application).toBe(0);
    expect(projection.applicationCount).toBe(0);
  });

  it('splits protected time into gym (from the routine) and other, over the whole term', () => {
    const input = testInput();
    input.protectedBlocks = [
      { id: `${GYM_ID}:MON`, day: 'MON', start: '07:00', end: '08:00', label: 'Gym' },
      { id: `${GYM_ID}:WED`, day: 'WED', start: '07:00', end: '08:00', label: 'Gym' },
      { id: 'p1', day: 'SUN', start: '16:00', end: '20:00', label: 'Sunday family time' },
    ];
    const projection = projectSemester(input);
    const weeks = termWeeks(input).length;
    expect(projection.personal.gym).toBeCloseTo(2 * weeks, 0);
    expect(projection.personal.other).toBeCloseTo(4 * weeks, 0);
  });

  it('has no gym hours when the routine has none set', () => {
    const input = testInput();
    input.protectedBlocks = [{ id: 'p1', day: 'SUN', start: '16:00', end: '20:00', label: 'Sunday family time' }];
    expect(projectSemester(input).personal.gym).toBe(0);
  });
});

describe('projectByCourse', () => {
  it('splits the term’s prep and upkeep hours by course, most demanding first', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    const byCourse = projectByCourse(input);
    expect(byCourse).toHaveLength(1);
    expect(byCourse[0].course.id).toBe('c1');
    expect(byCourse[0].prep).toBeGreaterThan(0);
    expect(byCourse[0].upkeep).toBeGreaterThan(0);
    expect(byCourse[0].total).toBeCloseTo(byCourse[0].prep + byCourse[0].upkeep, 5);
    expect(byCourse[0].share).toBeCloseTo(1, 5);
  });

  it('still lists a course with nothing due, at zero prep', () => {
    const input = testInput();
    input.courses[0].deliverables = [];
    const byCourse = projectByCourse(input);
    expect(byCourse[0].prep).toBe(0);
    expect(byCourse[0].upkeep).toBeGreaterThan(0);
  });
});

describe('projectCapacity', () => {
  it('is positive and larger than a single week’s capacity', () => {
    const input = testInput();
    expect(projectCapacity(input)).toBeGreaterThan(50);
  });
});

describe('dayAdherence and termAdherence', () => {
  it('is empty with no schedule', () => {
    const input = testInput();
    expect(dayAdherence(input, null, '2026-10-21T18:00:00Z')).toEqual([]);
    expect(termAdherence(input, null, '2026-10-21T18:00:00Z').pct).toBeNull();
  });

  it('counts a done block in full and an unanswered past block as not done, added across days', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    const schedule = {
      blocks: [
        { id: 'b1', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: true },
        { id: 'b2', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study' as const, start: '2026-10-20T14:00:00Z', end: '2026-10-20T16:00:00Z', pinned: false, done: false },
      ],
      unplaced: [],
      options: [],
    };
    const now = '2026-10-21T18:00:00Z'; // after both blocks' days have passed
    const days = dayAdherence(input, schedule, now);
    expect(days).toHaveLength(2);
    expect(days[0].pct).toBe(1); // done
    expect(days[1].pct).toBe(0); // over, unanswered -> not counted
    const term = termAdherence(input, schedule, now);
    expect(term.plannedH).toBeCloseTo(4, 5);
    expect(term.countedH).toBeCloseTo(2, 5);
    expect(term.pct).toBeCloseTo(0.5, 5);
  });

  it('leaves out a day with no planned blocks rather than counting it as 0%', () => {
    const input = testInput();
    const schedule = { blocks: [], unplaced: [], options: [] };
    expect(dayAdherence(input, schedule, '2026-10-21T18:00:00Z')).toEqual([]);
  });
});

describe('termIsOver', () => {
  it('is false during the term and true well after it', () => {
    const input = testInput();
    expect(termIsOver(input, '2026-10-21T18:00:00Z')).toBe(false);
    expect(termIsOver(input, '2027-01-05T18:00:00Z')).toBe(true);
  });
});
