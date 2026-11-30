import { describe, expect, it } from 'vitest';
import type { Course, ExtractedSyllabus } from '../../../types';
import { findOutline, NO_SECTION, resolveSections, sectionsFromD2l, weightsFromOutline } from '../outlines';

const file = (topicId: number, title: string, module = 'Content', orgUnitId = 1) => ({ orgUnitId, topicId, title, module, available: null, modified: null });

describe('findOutline', () => {
  it('picks the outline over lecture slides, and only in its own course', () => {
    const files = [file(1, 'Lecture 1 - Intro'), file(2, 'ABCD 511 Course Outline F26'), file(3, 'Week 2 slides'), file(4, 'Syllabus', 'Content', 2)];
    expect(findOutline(files, 1)?.topicId).toBe(2);
    expect(findOutline(files, 2)?.topicId).toBe(4);
    expect(findOutline([file(5, 'Course info.pdf', 'Start Here')], 1)).toBeNull(); // not sure enough
    expect(findOutline([file(6, 'Midterm outline'), file(7, 'Lecture notes')], 1)).toBeNull();
    expect(findOutline(undefined, 1)).toBeNull();
  });
});

describe('sectionsFromD2l', () => {
  it('reads the section from the course name or code', () => {
    expect(sectionsFromD2l({ code: 'SENG511_F2026', name: 'SENG 511 L01 - (Fall 2026) - Project Management' })).toEqual(['L01']);
    expect(sectionsFromD2l({ code: 'FNCE341L02_W2027', name: 'Corporate Finance' })).toEqual(['L02']);
    expect(sectionsFromD2l({ code: 'ACCT323', name: 'ACCT 323 - Intermediate Accounting' })).toEqual([]);
  });
});

const meeting = (day: 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI', start: string, end: string, kind: 'lecture' | 'tutorial' | 'lab', section?: string) =>
  ({ day, start, end, recurrence: 'weekly' as const, kind, ...(section ? { section } : {}) });

const outline = (meetings: ExtractedSyllabus['class_meetings'], deliverables: ExtractedSyllabus['deliverables'] = []): ExtractedSyllabus => ({
  course_code: 'ABCD 511',
  course_name: 'Project Work',
  credits: 3,
  class_meetings: meetings,
  deliverables,
  weights_sum_pct: 100,
  warnings: [],
});

describe('resolveSections', () => {
  const two = outline([
    meeting('MON', '09:00', '10:15', 'lecture', 'L01'),
    meeting('WED', '09:00', '10:15', 'lecture', 'L01'),
    meeting('TUE', '14:00', '15:15', 'lecture', 'L02'),
    meeting('THU', '14:00', '15:15', 'lecture', 'L02'),
    meeting('FRI', '10:00', '10:50', 'tutorial', 'T01'),
    meeting('FRI', '12:00', '12:50', 'tutorial', 'T02'),
  ]);

  it("takes the lecture D2L names, and asks about the tutorial it can't know", () => {
    const r = resolveSections(two, ['L01']);
    expect(r.slots.map((s) => `${s.day} ${s.start}`)).toEqual(['MON 09:00', 'WED 09:00']);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0]).toMatchObject({ kind: 'tutorial', options: [{ section: 'T01' }, { section: 'T02' }] });
  });

  it('asks which lecture when D2L names none, and uses the answers', () => {
    expect(resolveSections(two, []).questions.map((q) => q.kind)).toEqual(['lecture', 'tutorial']);
    const r = resolveSections(two, [], { lecture: 'L02', tutorial: NO_SECTION });
    expect(r.questions).toEqual([]);
    expect(r.slots.map((s) => `${s.day} ${s.start}`)).toEqual(['TUE 14:00', 'THU 14:00']);
  });

  it('takes a single section, or times with no section, without asking', () => {
    const r = resolveSections(outline([meeting('TUE', '11:00', '12:15', 'lecture'), meeting('THU', '11:00', '12:15', 'lecture'), meeting('FRI', '09:00', '11:50', 'lab', 'B01')]), []);
    expect(r.questions).toEqual([]);
    expect(r.slots).toHaveLength(3);
  });
});

describe('weightsFromOutline', () => {
  const course: Course = {
    id: 'c1',
    code: 'ABCD 511',
    name: 'Project Work',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [],
    deliverables: [
      { id: 'c1:1', courseId: 'c1', title: 'Assignment 1', type: 'assignment', due: '2026-10-30T05:59:00Z', weightPct: 0, status: 'scheduled' },
      { id: 'c1:2', courseId: 'c1', title: 'Online quiz', type: 'quiz', due: '2026-10-16T22:30:00Z', weightPct: 0, status: 'scheduled' },
      { id: 'c1:3', courseId: 'c1', title: 'Quiz 10', type: 'quiz', due: '2026-11-20T22:30:00Z', weightPct: 0, status: 'scheduled' },
    ],
  };
  const x = outline([], [
    { title: 'Assignment 1: Budget', type: 'assignment', due: '2026-10-31T05:59:00Z', weight_pct: 20, confidence: 0.9 },
    { title: 'Quiz 1', type: 'quiz', due: '2026-10-16T22:30:00Z', weight_pct: 10, confidence: 0.9 },
    { title: 'Final exam', type: 'final', due: null, status: 'TBA', weight_pct: 40, confidence: 0.9 },
  ]);

  it('fills weights by title or same date, keeps D2L dates and lists differences, and adds outline-only items', () => {
    const r = weightsFromOutline(course, x, 'America/Edmonton');
    expect(r.course.deliverables.map((d) => [d.title, d.weightPct, d.status])).toEqual([
      ['Assignment 1', 20, 'scheduled'],
      ['Online quiz', 10, 'scheduled'], // same type and date as Quiz 1
      ['Quiz 10', 0, 'scheduled'], // "Quiz 1" isn't "Quiz 10"
      ['Final exam', 40, 'TBA'],
    ]);
    expect(r.course.deliverables[0].due).toBe('2026-10-30T05:59:00Z');
    expect(r.differences).toEqual(['Assignment 1: the outline says Oct 30, D2L says Oct 29. Juggle uses D2L\'s date.']);
    expect([r.weighted, r.added]).toEqual([2, 1]);
  });

  const item = (title: string, type: 'quiz' | 'assignment' | 'midterm', due: string | null, weightPct = 0) => ({ id: `x:${title}`, courseId: 'c1', title, type, due, weightPct, status: 'scheduled' as const });

  it('keeps a dated quiz the outline gives no weight of its own (best 2 of 3)', () => {
    const r = weightsFromOutline({ ...course, deliverables: [] }, outline([], [
      { title: 'Lab Quiz 2', type: 'quiz', due: '2026-11-03T18:50:00Z', weight_pct: 10, confidence: 0.9 },
      { title: 'Lab Quiz 3', type: 'quiz', due: '2026-12-01T18:50:00Z', weight_pct: 0, confidence: 0.9 },
      { title: 'Something ungraded', type: 'assignment', due: null, weight_pct: 0, confidence: 0.9 },
      { title: 'Class participation', type: 'assignment', due: null, weight_pct: 3, confidence: 0.9 },
    ]), 'America/Edmonton');
    expect(r.course.deliverables.map((d) => [d.title, d.due, d.status])).toEqual([
      ['Lab Quiz 2', '2026-11-03T18:50:00Z', 'scheduled'],
      ['Lab Quiz 3', '2026-12-01T18:50:00Z', 'scheduled'],
      ['Class participation', null, 'scheduled'],
    ]);
  });

  it('knows "Assignment Four" is Assignment 4, but not that quiz results are the quiz', () => {
    const r = weightsFromOutline({ ...course, deliverables: [item('Assignment Four', 'assignment', '2026-11-27T21:30:00Z'), item('Lab Quiz Two Results Upload', 'quiz', '2026-11-17T17:55:00Z')] }, outline([], [
      { title: 'Assignment 4', type: 'assignment', due: '2026-11-28T05:59:00Z', weight_pct: 5, confidence: 0.9 },
      { title: 'Lab Quiz 2', type: 'quiz', due: '2026-11-03T18:50:00Z', weight_pct: 10, confidence: 0.9 },
    ]), 'America/Edmonton');
    expect(r.course.deliverables.map((d) => [d.title, d.weightPct])).toEqual([['Assignment Four', 5], ['Lab Quiz Two Results Upload', 0], ['Lab Quiz 2', 10]]);
  });

  it('shares one line’s weight between its numbered items instead of giving it to the first', () => {
    const due = '2026-09-05T05:59:00Z';
    const reports = [1, 2, 3, 4, 5].map((n) => item(`Group Work Report ${n}`, 'assignment', due));
    const talks = [1, 2].map((n) => item(`Report on Presentations ${n}`, 'assignment', due));
    const r = weightsFromOutline({ ...course, deliverables: [...reports, ...talks] }, outline([], [
      { title: 'Group Work Reports', type: 'assignment', due, weight_pct: 40, confidence: 0.9 },
      { title: 'Reports on Presentations', type: 'assignment', due, weight_pct: 22, confidence: 0.9 },
    ]), 'America/Edmonton');
    expect(r.course.deliverables.map((d) => d.weightPct)).toEqual([8, 8, 8, 8, 8, 11, 11]);
    expect(r.added).toBe(0);
  });
});
