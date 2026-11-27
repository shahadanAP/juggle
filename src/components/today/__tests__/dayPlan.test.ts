import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import type { PlanBlock } from '../../../types';
import type { WeekItem } from '../../week/weekModel';
import { runText } from '../runText';
import { dayRange, focusIndex, lanesOf, mergeRuns, position, studyLine, studyProgress } from '../dayPlan';

const TZ = 'America/Edmonton'; // UTC-6 on Oct 30, 2026
const at = (hhmm: string) => DateTime.fromISO(`2026-10-30T${hhmm}`, { zone: TZ }).toUTC().toISO({ suppressMilliseconds: true }) ?? '';

function block(id: string, start: string, end: string, title = 'ACCT 323 Midterm prep', done = false): PlanBlock {
  return { id, taskId: 'prep:acct', title, kind: 'study', start: at(start), end: at(end), pinned: false, done };
}
const item = (b: PlanBlock): WeekItem => ({ kind: 'block', id: `block:${b.id}`, start: b.start, end: b.end, title: b.title, block: b });
const shift = (start: string, end: string): WeekItem => ({ kind: 'shift', id: `shift:${start}`, start: at(start), end: at(end), title: 'Cafe', projected: true, offCampus: true });

describe('mergeRuns', () => {
  it('joins back-to-back sittings of one task, and keeps other things apart', () => {
    const runs = mergeRuns([
      item(block('a', '12:00', '13:30')),
      item(block('b', '13:30', '15:00')),
      item(block('c', '15:30', '17:00')),
      shift('17:00', '21:00'),
      item(block('d', '21:00', '22:00')),
    ]);
    expect(runs.map((r) => [r.items.length, r.category])).toEqual([[3, 'study'], [1, 'work'], [1, 'study']]);
    expect(runs[0].start).toBe(at('12:00'));
    expect(runs[0].end).toBe(at('17:00'));
  });

  it("gives a run's length as the time booked, not counting a gap inside it", () => {
    const run = mergeRuns([item(block('a', '12:00', '13:30')), item(block('b', '13:30', '15:00')), item(block('c', '15:30', '17:00'))])[0];
    expect(runText(run, [], TZ).length).toBe('4 h 30 min');
  });

  it('keeps sittings more than 30 minutes apart as separate runs', () => {
    expect(mergeRuns([item(block('a', '09:00', '10:00')), item(block('b', '10:45', '11:45'))])).toHaveLength(2);
  });
});

describe('dayRange and position', () => {
  it('covers 7 am to 10 pm, wider when something falls outside', () => {
    const range = dayRange(mergeRuns([shift('17:00', '23:30')]), '2026-10-30', TZ, at('09:00'));
    expect(range.from).toBe(Date.parse(at('07:00')));
    expect(range.to - range.from).toBe(17 * 3_600_000); // 7 am to midnight
  });

  it('places instants along it, clamped to the ends', () => {
    const range = dayRange([], '2026-10-30', TZ, at('09:00'));
    expect(position(Date.parse(at('07:00')), range)).toBe(0);
    expect(position(Date.parse(at('14:30')), range)).toBe(0.5);
    expect(position(Date.parse(at('23:59')), range)).toBe(1);
  });
});

describe('focusIndex', () => {
  const runs = mergeRuns([item(block('a', '09:00', '10:00', 'A')), item(block('b', '12:00', '13:00', 'B'))]);
  it('focuses what is on now, else what is next, else nothing', () => {
    expect(focusIndex(runs, at('09:30'))).toBe(0);
    expect(focusIndex(runs, at('11:00'))).toBe(1);
    expect(focusIndex(runs, at('14:00'))).toBeNull();
  });
});

describe('lanesOf', () => {
  it('gives overlapping runs their own lane', () => {
    const runs = mergeRuns([item(block('a', '09:00', '11:00', 'A')), item(block('b', '10:00', '12:00', 'B')), item(block('c', '12:00', '13:00', 'C'))]);
    expect(lanesOf(runs)).toEqual({ lane: [0, 1, 0], count: 2 });
  });
});

describe('studyProgress (the ring)', () => {
  const blocks = [block('a', '09:00', '10:30'), block('b', '12:00', '13:30'), block('c', '15:00', '16:00'), block('d', '17:00', '18:00', 'X', true)];

  it('counts only blocks checked in as done; partly counts half', () => {
    expect(studyProgress(blocks, { a: 'done', b: 'partly', c: 'not_done' })).toEqual({ done: 1.5 + 0.75 + 1, total: 5, fraction: 0.65 });
  });

  it('never counts an unanswered block as done, even once it is over', () => {
    expect(studyProgress(blocks, {}).done).toBe(1);
  });

  it('is empty, not full, when nothing is planned', () => {
    expect(studyProgress([], {})).toEqual({ done: 0, total: 0, fraction: 0 });
  });
});

describe('studyLine (Home)', () => {
  const blocks = [block('a', '15:30', '17:00'), block('b', '19:00', '20:30')];
  it('says what is planned until a block has ended', () => {
    expect(studyLine(blocks, {}, at('09:00'), TZ)).toBe('3 h planned · first at 3:30 pm');
  });
  it('then counts only checked-in hours', () => {
    expect(studyLine(blocks, {}, at('18:00'), TZ)).toBe('0 of 3 h study done');
    expect(studyLine(blocks, { a: 'done' }, at('18:00'), TZ)).toBe('1.5 of 3 h study done');
  });
});
