import { describe, expect, it } from 'vitest';
import type { Course } from '../../../types';
import { coursesFromCalendar, parseCourseLocation } from '../d2lCourses';

const TERM = { start: '2026-09-07', end: '2026-12-18' };
const TZ = 'America/Edmonton';
const ev = (uid: string, title: string, location: string, end = '2026-10-16T05:59:00Z') => ({ uid, title, start: end, end, location });

describe('parseCourseLocation', () => {
  it('reads the course code and name D2L puts in the location', () => {
    expect(parseCourseLocation('SENG 511 L01 - (Fall 2026) - Software Project Management')).toEqual({ code: 'SENG 511', name: 'Software Project Management' });
    expect(parseCourseLocation('CPSC 399.07 F26 – The Command Line Interface')).toEqual({ code: 'CPSC 399.07', name: 'The Command Line Interface' });
    expect(parseCourseLocation('ENTI 333 L01 - L02  (Fall 2026) - Generative AI and Prompting')).toEqual({ code: 'ENTI 333', name: 'Generative AI and Prompting' });
    expect(parseCourseLocation('acct217')).toEqual({ code: 'ACCT 217', name: '' });
  });

  it('ignores places that are not courses', () => {
    for (const place of ['University of Calgary', 'Science Co-op Preparation', 'tba', undefined, '', 'HNSC 128 (Faculty of Science - Program Portal)']) expect(parseCourseLocation(place)).toBeNull();
  });
});

describe('coursesFromCalendar', () => {
  const events = [
    ev('1', 'Quiz 1 - Due', 'ABCD 511 L01 - (Fall 2026) - Project Work'),
    ev('2', 'Quiz 1 - Available', 'ABCD 511 L01 - (Fall 2026) - Project Work'),
    ev('3', 'Homework 2 - Due', 'WXYZ 399.07 F26 – The Command Line', '2026-10-23T05:59:00Z'),
    ev('4', 'Dropbox Special Access: Homework 2 - Due', 'WXYZ 399.07 F26 – The Command Line', '2026-10-23T05:59:00Z'),
    ev('5', 'Open house', 'University of Calgary'),
    ev('6', 'Essay - Due', 'OLDC 101 L01 - (Winter 2026) - Last term', '2026-04-10T05:59:00Z'),
    ev('7', 'Workshop - Due', 'HNSC 128 (Faculty of Science - Program Portal)', '2026-10-20T05:59:00Z'),
  ];

  it('finds the courses that have something due this term, with their due dates', () => {
    const { courses, drafts } = coursesFromCalendar(events, TERM, TZ);
    expect(courses.map((c) => [c.code, c.name, c.due])).toEqual([
      ['ABCD 511', 'Project Work', 1],
      ['WXYZ 399.07', 'The Command Line', 1],
    ]);
    const abcd = drafts[0];
    expect(abcd.rows.map((r) => [r.title, r.type, r.dueDate, r.dueTime, r.weightPct])).toEqual([['Quiz 1', 'quiz', '2026-10-15', '23:59', '0']]);
    expect(drafts.every((d) => d.editingId === null && d.credits === '3')).toBe(true);
  });

  it('leaves out courses the student already has', () => {
    const have = [{ id: 'c', code: 'ABCD511' } as Course];
    expect(coursesFromCalendar(events, TERM, TZ, have).courses.map((c) => c.code)).toEqual(['WXYZ 399.07']);
  });

  it('finds nothing in an empty or unrelated calendar', () => {
    expect(coursesFromCalendar([], TERM, TZ).courses).toEqual([]);
    expect(coursesFromCalendar([ev('9', 'Open house', 'University of Calgary')], TERM, TZ).courses).toEqual([]);
  });
});
