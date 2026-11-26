import { describe, expect, it } from 'vitest';
import type { ExtractedRoster, ExtractedSyllabus } from '../../types';
import { courseFromExtraction, shiftsFromRoster, slugify } from '../fromExtraction';

const syllabus: ExtractedSyllabus = {
  course_code: ' FNCE 341 ',
  course_name: 'Corporate Finance',
  credits: 3,
  class_meetings: [{ day: 'MON', start: '10:00', end: '11:15', recurrence: 'weekly' }],
  deliverables: [
    { title: 'Midterm', type: 'midterm', due: '2026-10-22T00:00:00Z', weight_pct: 30, confidence: 0.95 },
    { title: 'Final exam', type: 'final', due: null, status: 'TBA', weight_pct: 40, confidence: 0.9 },
    { title: 'Participation', type: 'assignment', due: null, weight_pct: 15, confidence: 0.7 },
    { title: 'Case #1 (group)', type: 'case_report', due: '2026-11-20T18:00:00-07:00', weight_pct: 15, confidence: 0.6 },
  ],
  weights_sum_pct: 100,
  warnings: [],
};

describe('courseFromExtraction', () => {
  it('maps fields with defaults and stable ids', () => {
    const c = courseFromExtraction(syllabus);
    expect(c).toMatchObject({
      id: 'course:fnce-341',
      code: 'FNCE 341',
      name: 'Corporate Finance',
      credits: 3,
      difficulty: 'normal',
      targetBand: 'B',
      classMeetings: [{ day: 'MON', start: '10:00', end: '11:15', recurrence: 'weekly' }],
    });
    expect(c.deliverables.map((d) => d.id)).toEqual([
      'course:fnce-341:1-midterm',
      'course:fnce-341:2-final-exam',
      'course:fnce-341:3-participation',
      'course:fnce-341:4-case-1-group',
    ]);
    expect(courseFromExtraction(syllabus)).toEqual(c);
  });

  it('keeps TBA items TBA with no date, and normalises dates to UTC', () => {
    const [mid, fin, part, cas] = courseFromExtraction(syllabus).deliverables;
    expect(mid).toMatchObject({ due: '2026-10-22T00:00:00Z', status: 'scheduled', weightPct: 30, courseId: 'course:fnce-341' });
    expect(fin).toMatchObject({ due: null, status: 'TBA' });
    expect(part).toMatchObject({ due: null, status: 'scheduled' });
    expect(cas.due).toBe('2026-11-21T01:00:00Z');
  });

  it('respects options', () => {
    const c = courseFromExtraction(syllabus, { id: 'c1', difficulty: 'hard', targetBand: 'A' });
    expect(c).toMatchObject({ id: 'c1', difficulty: 'hard', targetBand: 'A' });
    expect(c.deliverables[0].id).toBe('c1:1-midterm');
  });
});

describe('shiftsFromRoster', () => {
  it('converts local wall times to UTC across the DST change (Sun Nov 1 2026, Denver; Alberta no longer changes clocks)', () => {
    const roster: ExtractedRoster = {
      shifts: [
        { date: '2026-10-31', start: '09:00', end: '17:00', confidence: 0.9 }, // MDT, UTC-6
        { date: '2026-11-01', start: '09:00', end: '17:00', confidence: 0.9 }, // MST, UTC-7
      ],
      warnings: [],
    };
    const shifts = shiftsFromRoster(roster, '2026-10-26', 'America/Denver', 'Cafe', true);
    expect(shifts).toEqual([
      {
        id: 'roster:2026-10-26:cafe:2026-10-31T09:00',
        jobLabel: 'Cafe',
        offCampus: true,
        start: '2026-10-31T15:00:00Z',
        end: '2026-10-31T23:00:00Z',
        confirmed: true,
      },
      {
        id: 'roster:2026-10-26:cafe:2026-11-01T09:00',
        jobLabel: 'Cafe',
        offCampus: true,
        start: '2026-11-01T16:00:00Z',
        end: '2026-11-02T00:00:00Z',
        confirmed: true,
      },
    ]);
  });

  it('handles an overnight shift that spans the DST change (9 real hours)', () => {
    const roster: ExtractedRoster = { shifts: [{ date: '2026-10-31', start: '22:00', end: '06:00', confidence: 1 }], warnings: [] };
    const [s] = shiftsFromRoster(roster, '2026-10-26', 'America/Denver', 'Bar', false);
    expect(s.start).toBe('2026-11-01T04:00:00Z');
    expect(s.end).toBe('2026-11-01T13:00:00Z');
  });

  it('is deterministic, sorted, and skips unreadable rows', () => {
    const roster: ExtractedRoster = {
      shifts: [
        { date: '2026-11-05', start: '17:00', end: '21:00', confidence: 1 },
        { date: '2026-11-03', start: '17:00', end: '21:00', confidence: 1 },
        { date: 'not-a-date', start: '17:00', end: '21:00', confidence: 0.3 },
      ],
      warnings: [],
    };
    const a = shiftsFromRoster(roster, '2026-11-02', 'America/Denver', 'Kensington Cafe', true);
    expect(a).toEqual(shiftsFromRoster(roster, '2026-11-02', 'America/Denver', 'Kensington Cafe', true));
    expect(a.map((s) => s.start)).toEqual(['2026-11-04T00:00:00Z', '2026-11-06T00:00:00Z']);
    expect(a[0].id).toBe('roster:2026-11-02:kensington-cafe:2026-11-03T17:00');
  });
});

describe('slugify', () => {
  it('makes safe id parts', () => {
    expect(slugify('FNCE 341')).toBe('fnce-341');
    expect(slugify('  Midterm #1 (in class) ')).toBe('midterm-1-in-class');
    expect(slugify('***')).toBe('item');
  });
});
