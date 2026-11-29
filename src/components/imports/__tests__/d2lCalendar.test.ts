import { describe, expect, it } from 'vitest';
// The real parser: a D2L-shaped calendar must come through to the confirm table.
import { deliverablesFromCalendar, parseICS } from '../../../playbooks';
import type { Course } from '../../../types';
import { eventsFromResponse } from '../d2lModel';

/** Shaped like a D2L export: the course is in LOCATION, titles end in " - Due" or " - Available". */
const event = (uid: string, title: string, location: string) =>
  ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `LOCATION:${location}`, 'DTSTART:20261016T223000Z', 'DTEND:20261016T223000Z', 'END:VEVENT'].join('\r\n');
const ICS = [
  'BEGIN:VCALENDAR',
  event('1', 'Quiz 6 - Due', 'ABCD 511 L01 - (Fall 2026) - Project Work'),
  event('2', 'Quiz 6 - Available', 'ABCD 511 L01 - (Fall 2026) - Project Work'),
  event('3', 'Homework 2 - Due', 'WXYZ 399.07 F26 – The Command Line'),
  event('4', 'Open house', 'University of Example'),
  event('5', 'Homework 9 - Due', 'WXYZ 399.08 F26 – Another topic'),
  'END:VCALENDAR',
].join('\r\n');

const course = (id: string, code: string): Course => ({ id, code, name: code, credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] });
const courses = [course('a', 'ABCD 511'), course('w', 'WXYZ 399.07')];

describe('D2L calendar import', () => {
  it("matches courses named in the location, skips opening dates and drops D2L's ending", () => {
    const out = deliverablesFromCalendar(parseICS(ICS), courses);
    expect(out.map((d) => [d.courseId, d.title, d.type])).toEqual([
      ['a', 'Quiz 6', 'quiz'],
      ['w', 'Homework 2', 'assignment'],
    ]);
  });

  it('keeps the location when the events come from the link endpoint', () => {
    const fromServer = eventsFromResponse(parseICS(ICS));
    expect(deliverablesFromCalendar(fromServer ?? [], courses)).toHaveLength(2);
  });
});
