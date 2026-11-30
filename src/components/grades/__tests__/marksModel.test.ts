import { describe, expect, it } from 'vitest';
import type { Course, D2lSnapshot, Deliverable, PlannerInput } from '../../../types';
import { applyMarks, d2lMarks, markPct, newMarks, startsTicked, titleLikeness, undoMarks } from '../marksModel';

// Every name and mark here is made up.
const TZ = 'America/Edmonton';
const d = (id: string, title: string, weightPct = 10, due: string | null = null): Deliverable => ({ id, courseId: 'c1', title, type: 'assignment', due, weightPct, status: 'scheduled' });
const course: Course = {
  id: 'c1',
  code: 'FNCE 341',
  name: 'Corporate Finance',
  credits: 3,
  difficulty: 'normal',
  targetBand: 'B',
  classMeetings: [],
  deliverables: [
    d('d2l:dropbox:7', 'Problem Set 5'),
    d('a1', 'Assignment 1'),
    d('a2', 'Assignment 2'),
    d('mid', 'Midterm Exam', 25),
    d('qz', 'Quizzes', 15),
    d('rep', 'Project Report', 0),
    d('pres', 'Project Presentation', 5),
    d('fin', 'Final', 25),
  ],
};
const input = { courses: [course], grades: [] } as unknown as PlannerInput;
let nextId = 100;
const g = (name: string, n: number | null, of: number | null = 100, extra: Partial<NonNullable<D2lSnapshot['grades']>[number]> = {}) => ({
  orgUnitId: 101,
  gradeObjectId: nextId++,
  name,
  pointsNumerator: n,
  pointsDenominator: of,
  weight: null,
  ...extra,
});
const snap = (grades: D2lSnapshot['grades'], items: D2lSnapshot['items'] = []): D2lSnapshot => ({
  version: 1,
  host: 'd2l.example.ca',
  readAt: '2026-11-28T17:00:00Z',
  api: { lp: '1', le: '1' },
  courses: [{ orgUnitId: 101, code: 'X', name: 'FNCE 341 L01 - (Fall 2026) - Corporate Finance', start: null, end: null }],
  items,
  grades,
  skipped: [],
});
const matched = (grades: D2lSnapshot['grades'], items: D2lSnapshot['items'] = []) => d2lMarks(snap(grades, items), input, TZ).map((m) => [m.name, m.deliverableId, m.pct]);
const none = new Set<string>();

describe('markPct', () => {
  it('turns points into a percent, and nothing into null', () => {
    expect(markPct({ pointsNumerator: 8, pointsDenominator: 12 })).toBe(66.67);
    expect(markPct({ pointsNumerator: 0, pointsDenominator: 10 })).toBe(0);
    expect(markPct({ pointsNumerator: 11, pointsDenominator: 10 })).toBe(100);
    expect(markPct({ pointsNumerator: null, pointsDenominator: 10 })).toBeNull();
    expect(markPct({ pointsNumerator: 5, pointsDenominator: 0 })).toBeNull();
    expect(markPct({ pointsNumerator: 5, pointsDenominator: null })).toBeNull();
  });
});

describe('matching D2L marks to the plan', () => {
  it('matches by name: numbers must agree, extra words after a number are fine', () => {
    expect(matched([g('Assignment #2 - Bonds', 80), g('FNCE 341 Mid-term', 70), g('A completely different thing', 50), g('Final Exam', 60)])).toEqual([
      ['Assignment #2 - Bonds', 'a2', 80],
      ['FNCE 341 Mid-term', 'mid', 70],
      ['A completely different thing', null, 50],
      ['Final Exam', 'fin', 60],
    ]);
    expect(titleLikeness('Quiz 1', 'Quiz 10', 'X 100')).toBe(0);
    expect(titleLikeness('HW 3', 'Homework 3', 'X 100')).toBe(1);
  });

  it('never mixes up two parts of a project, or the final exam with a final project', () => {
    expect(matched([g('Project - Presentation', 90), g('Project', 70), g('Final Project', 75)])).toEqual([
      ['Project - Presentation', 'pres', 90],
      ['Project', null, 70],
      ['Final Project', null, 75],
    ]);
  });

  it('uses D2L’s own link between a mark and its assignment, whatever the name', () => {
    const link = { orgUnitId: 101, source: 'dropbox' as const, id: 'dropbox:7', title: 'Problem Set 5', due: null, gradeObjectId: 900 };
    expect(matched([g('PS Five!', 9, 10, { gradeObjectId: 900 })], [link])).toEqual([['PS Five!', 'd2l:dropbox:7', 90]]);
  });

  it('takes a category total for one "Quizzes" item; without one, averages the quizzes', () => {
    const total = matched([g('Quiz 1', 60), g('Quiz 2', 80), g('Quizzes', 72, 100, { rollup: true }), g('Labs', 50, 100, { rollup: true })]);
    expect(total).toEqual([
      ['Quiz 1', null, 60],
      ['Quiz 2', null, 80],
      ['Quizzes', 'qz', 72],
    ]);
    const marks = d2lMarks(snap([g('Quiz 1', 60), g('Quiz 2', 81)]), input, TZ);
    const after = applyMarks(input, marks.map((mark) => ({ mark, deliverableId: mark.deliverableId ?? '' })));
    expect(after.grades).toEqual([{ deliverableId: 'qz', scorePct: 70.5 }]);
    expect(d2lMarks(snap([g('Quiz 1', 60), g('Quiz 2', 81)]), after, TZ).every((m) => m.saved)).toBe(true);
  });

  it('leaves out ungraded items and courses not in the plan', () => {
    expect(matched([g('Assignment 1', null), g('Assignment 2', 70, 100, { orgUnitId: 555 })])).toEqual([]);
  });
});

describe('new marks and saving', () => {
  it('is new until saved or put aside, and again when the mark changes', () => {
    const grade = g('Assignment 1', 8, 10);
    const [m] = d2lMarks(snap([grade]), input, TZ);
    expect(newMarks([m], none)).toHaveLength(1);
    expect(newMarks([m], new Set([m.seenKey]))).toHaveLength(0);
    const [changed] = d2lMarks(snap([{ ...grade, pointsNumerator: 9 }]), input, TZ);
    expect(newMarks([changed], new Set([m.seenKey]))).toHaveLength(1);
    const after = applyMarks(input, [{ mark: m, deliverableId: 'a1' }]);
    expect(after.grades).toEqual([{ deliverableId: 'a1', scorePct: 80 }]);
    expect(newMarks(d2lMarks(snap([grade]), after, TZ), none)).toHaveLength(0);
  });

  it('doesn’t tick a 0 or an unmatched mark by itself', () => {
    const [zero, unknown, fine] = d2lMarks(snap([g('Assignment 1', 0), g('Mystery', 50), g('Assignment 2', 75)]), input, TZ);
    expect([zero, unknown, fine].map((m) => startsTicked(m, none))).toEqual([false, false, true]);
    expect(zero.note).toMatch(/placeholder/);
  });

  it('fills a missing weight from D2L only while the course stays within 100%, and undoes cleanly', () => {
    const rows = d2lMarks(snap([g('Project Report', 88, 100, { weight: 20 })]), input, TZ);
    const tooMuch = applyMarks(input, [{ mark: rows[0], deliverableId: 'rep' }]); // 100% already listed
    expect(tooMuch.courses[0].deliverables.find((x) => x.id === 'rep')?.weightPct).toBe(0);

    const room = { ...input, courses: [{ ...course, deliverables: course.deliverables.filter((x) => x.id !== 'fin') }] };
    const after = applyMarks(room, [{ mark: rows[0], deliverableId: 'rep' }]);
    expect(after.courses[0].deliverables.find((x) => x.id === 'rep')?.weightPct).toBe(20);
    const edited = { ...after, grades: [...after.grades, { deliverableId: 'a2', scorePct: 64 }] }; // typed in since
    const undone = undoMarks(edited, room, after);
    expect(undone.grades).toEqual([{ deliverableId: 'a2', scorePct: 64 }]);
    expect(undone.courses).toEqual(room.courses);
  });
});
