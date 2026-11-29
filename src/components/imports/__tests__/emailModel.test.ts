import { DateTime } from 'luxon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deliverable, ExtractedEmailItem, PlannerInput } from '../../../types';

vi.mock('../../../lib/engine', () => ({
  deliverablesFromCalendar: vi.fn(() => []),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
}));

import { testInput } from '../../week/__tests__/weekFixture';
import { shiftsForWeek } from '../../week/weekModel';
import {
  applyEmailRows,
  appliedLine,
  emailErrors,
  explainChange,
  matchRow,
  rowNotes,
  rowSpan,
  rowsFromEmail,
  stableHash,
} from '../emailModel';

// Denver still changes clocks (Nov 1, 2026), so these cover DST; Alberta stays on UTC-6 from then.
const TZ = 'America/Denver';
const TODAY = '2026-10-20'; // Tue of week 7 (Oct 19–25)
/** Expected UTC for a local Denver wall-clock time, computed with luxon (never a hard-coded offset). */
const at = (local: string, zone = TZ): string => DateTime.fromISO(local, { zone }).toUTC().toISO({ suppressMilliseconds: true }) ?? 'invalid';

const item = (over: Partial<ExtractedEmailItem> = {}): ExtractedEmailItem => ({
  kind: 'shift',
  title: 'Cover shift',
  courseCode: null,
  deliverableType: null,
  start: at('2026-10-22T17:00'),
  end: at('2026-10-22T21:00'),
  allDay: false,
  confidence: 0.95,
  quote: 'Could you cover Thursday 5 to 9?',
  ...over,
});
const deadline = (over: Partial<ExtractedEmailItem> = {}) =>
  item({ kind: 'deadline', title: 'Quiz 3', courseCode: 'fnce 341', deliverableType: 'quiz', start: at('2026-11-05T23:59'), end: null, allDay: true, ...over });

const QUIZ_2: Deliverable = { id: 'q2', courseId: 'c1', title: 'Quiz 2', type: 'quiz', due: at('2026-10-29T23:59'), weightPct: 10, status: 'scheduled' };
const QUIZ_1: Deliverable = { id: 'q1', courseId: 'c1', title: 'Quiz 1', type: 'quiz', due: at('2026-10-01T23:59'), weightPct: 10, status: 'done' };
const FINAL: Deliverable = { id: 'final', courseId: 'c1', title: 'Final exam', type: 'final', due: null, weightPct: 40, status: 'TBA' };

function withDeliverables(): PlannerInput {
  const input = testInput();
  input.courses[0].deliverables = [QUIZ_1, QUIZ_2, FINAL];
  return input;
}
const rows = (items: ExtractedEmailItem[], input: PlannerInput = testInput()) => rowsFromEmail({ items, warnings: [] }, input, TZ, TODAY);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('email rows', () => {
  it('shows each item in local time and pre-matches the course code', () => {
    const [shift, quiz, interview] = rows([
      item(),
      deadline(),
      item({ kind: 'event', title: 'Interview with ATB', start: at('2026-10-23T14:00'), end: null, quote: 'Friday at 2 pm' }),
    ]);
    expect(shift).toMatchObject({ kind: 'shift', date: '2026-10-22', start: '17:00', end: '21:00', include: true, confidence: 0.95, quote: 'Could you cover Thursday 5 to 9?' });
    expect(quiz).toMatchObject({ kind: 'deadline', courseId: 'c1', type: 'quiz', date: '2026-11-05', start: '23:59', include: true });
    expect(interview).toMatchObject({ kind: 'event', start: '14:00', end: '15:00', endGuessed: true, include: true });
    expect(rowNotes(interview, matchRow(interview, testInput(), TZ), TZ, TODAY)).toEqual([
      { tone: 'info', text: "The email doesn't say when it ends, so Juggle set one hour." },
    ]);
  });

  it('converts across the clock change both ways (DST-safe)', () => {
    // Oct 30 is MDT (UTC-6); Nov 3 is MST (UTC-7). The same local 6 pm must come back as 6 pm.
    for (const day of ['2026-10-30', '2026-11-03']) {
      const [row] = rows([item({ start: at(`${day}T18:00`), end: at(`${day}T22:00`) })]);
      expect(row).toMatchObject({ date: day, start: '18:00', end: '22:00' });
      expect(rowSpan(row, TZ)).toEqual({ start: at(`${day}T18:00`), end: at(`${day}T22:00`) });
    }
    // An overnight shift ends the next day.
    const [late] = rows([item({ start: at('2026-10-31T22:00'), end: at('2026-11-01T02:00') })]);
    expect(late).toMatchObject({ start: '22:00', end: '02:00' });
    expect(rowSpan(late, TZ)?.end).toBe(at('2026-11-01T02:00'));
  });

  it('starts low-confidence, past and repeated items unticked, each with a text note', () => {
    const input = testInput();
    const [unsure, past, first, twin] = rows([item({ confidence: 0.6 }), item({ start: at('2026-10-19T17:00'), end: at('2026-10-19T21:00') }), item({ start: at('2026-10-23T09:00'), end: at('2026-10-23T12:00') }), item({ start: at('2026-10-23T09:00'), end: at('2026-10-23T12:00') })], input);
    expect([unsure.include, past.include, first.include, twin.include]).toEqual([false, false, true, false]);
    expect(rowNotes(unsure, matchRow(unsure, input, TZ), TZ, TODAY)).toEqual([{ tone: 'check', text: "Juggle wasn't sure it read this one right. Compare it with the email." }]);
    expect(rowNotes(past, matchRow(past, input, TZ), TZ, TODAY)).toEqual([{ tone: 'info', text: 'This date has passed.' }]);
    expect(rowNotes(twin, matchRow(twin, input, TZ), TZ, TODAY)).toEqual([{ tone: 'info', text: 'Listed twice in the email.' }]);
  });

  it('leaves a deadline without a matching course ticked but needing a course', () => {
    const [row] = rows([deadline({ courseCode: 'HIST 200' })]);
    expect(row).toMatchObject({ courseId: '', include: true });
    expect(emailErrors([row], testInput().courses)).toEqual({ [`${row.key}.courseId`]: 'Pick the course this is for.' });
    expect(emailErrors([row], [])).toEqual({ [`${row.key}.courseId`]: 'Add this course to your plan first, or untick it.' });
    expect(emailErrors([{ ...row, include: false }], [])).toEqual({});
  });

  it('checks titles, dates and times before anything is added', () => {
    const [shift] = rows([item({ end: null })]);
    expect(shift.end).toBe('');
    const errors = emailErrors([{ ...shift, title: ' ', date: '2026-02-30' }], testInput().courses);
    expect(errors).toEqual({
      [`${shift.key}.title`]: 'Name this shift, e.g. Cover shift.',
      [`${shift.key}.date`]: 'Pick the date.',
      [`${shift.key}.end`]: 'Enter an end time.',
    });
    expect(emailErrors([{ ...shift, end: '17:00' }], [])).toEqual({ [`${shift.key}.end`]: 'End at a different time than it starts.' });
  });
});

describe('what is already in the plan', () => {
  it('finds shifts on the roster or in the usual week, and events with the same times', () => {
    const input = testInput();
    // Week 8 has a confirmed roster with a Tuesday 5–9 pm shift; week 7 uses the usual Saturday 10–5.
    const [rostered, usual, dentist] = rows(
      [
        item({ start: '2026-10-27T23:00:00Z', end: '2026-10-28T03:00:00Z' }),
        item({ start: at('2026-10-24T10:00'), end: at('2026-10-24T17:00') }),
        item({ kind: 'event', title: 'Dentist appointment', start: '2026-10-22T21:00:00Z', end: '2026-10-22T22:00:00Z' }),
      ],
      input,
    );
    expect([rostered.include, usual.include, dentist.include]).toEqual([false, false, false]);
    expect(matchRow(rostered, input, TZ)).toEqual({ kind: 'duplicate', text: 'Already in your plan: your Cafe shift.' });
    expect(matchRow(usual, input, TZ)).toEqual({ kind: 'duplicate', text: 'Already in your plan: your usual Cafe shift.' });
    expect(matchRow(dentist, input, TZ)).toEqual({ kind: 'duplicate', text: 'Already in your plan as "Dentist".' });
  });

  it('treats the same course, date and a similar title as a duplicate, and another date as a move', () => {
    const input = withDeliverables();
    const [same, moved, vague, final] = rows(
      [
        deadline({ title: 'FNCE 341 Quiz 2', start: at('2026-10-29T23:59') }),
        deadline({ title: 'Quiz 2', start: at('2026-11-05T10:00'), allDay: false }),
        deadline({ title: 'quiz', start: at('2026-11-06T23:59') }),
        deadline({ title: 'Final exam', deliverableType: 'final', start: at('2026-12-14T09:00'), allDay: false }),
      ],
      input,
    );
    expect(matchRow(same, input, TZ)).toEqual({ kind: 'duplicate', text: 'Already in your plan as "Quiz 2".' });
    expect(same.include).toBe(false);
    expect(matchRow(moved, input, TZ)).toEqual({ kind: 'moves', deliverable: QUIZ_2 });
    expect(moved.include).toBe(true);
    // "quiz" is like both quizzes, but Quiz 1 is done, so only Quiz 2 can be the one that moved.
    expect(matchRow(vague, input, TZ)).toEqual({ kind: 'moves', deliverable: QUIZ_2 });
    expect(rowNotes(moved, matchRow(moved, input, TZ), TZ, TODAY)).toEqual([{ tone: 'info', text: 'Moves "Quiz 2" from Thu, Oct 29 to Thu, Nov 5.' }]);
    expect(rowNotes(final, matchRow(final, input, TZ), TZ, TODAY)[0].text).toBe('Moves "Final exam" from no date yet to Mon, Dec 14.');
    expect(matchRow({ ...moved, courseId: '' }, input, TZ)).toEqual({ kind: 'new' });
  });
});

describe('a shift the email moves', () => {
  // Week 7 (Oct 19–25) uses the usual week: Tue 5–9 pm and Sat 10 am – 5 pm at the Cafe.
  it('replaces that day\'s shift instead of adding a second one', () => {
    const input = testInput();
    const [moved] = rows([item({ title: 'Moved shift', start: at('2026-10-24T11:00'), end: at('2026-10-24T18:00'), quote: 'your Saturday shift is moved to 11-6' })], input);
    const match = matchRow(moved, input, TZ);
    expect(match).toMatchObject({ kind: 'moves-shift', shift: { start: at('2026-10-24T10:00'), end: at('2026-10-24T17:00') } });
    expect(moved.include).toBe(true);
    expect(rowNotes(moved, match, TZ, TODAY)[0].text).toBe("Replaces your usual Cafe shift that day (10 am – 5 pm), so it isn't counted twice.");

    const { input: next, items } = applyEmailRows(input, [moved], TZ);
    const week = shiftsForWeek(next, '2026-10-19');
    expect(week.map((s) => [s.start, s.end, s.confirmed])).toEqual([
      [at('2026-10-20T17:00'), at('2026-10-20T21:00'), true],
      [at('2026-10-24T11:00'), at('2026-10-24T18:00'), true],
    ]);
    expect(items[0].change.type).toBe('confirm_week_shifts');
    expect(appliedLine(items[0], TZ)).toContain('(moved from 10 am)');
    // Other weeks keep the usual pattern.
    expect(shiftsForWeek(next, '2026-11-02').every((s) => !s.confirmed)).toBe(true);
  });

  it('keeps an extra shift on the same week, and moves a same-day shift only when the email says so', () => {
    const input = testInput();
    const [extra, moved] = rows(
      [item(), item({ title: 'Moved shift', start: at('2026-10-24T11:00'), end: at('2026-10-24T18:00'), quote: 'Saturday is now 11-6 instead' })],
      input,
    );
    const { input: next } = applyEmailRows(input, [extra, moved], TZ);
    expect(shiftsForWeek(next, '2026-10-19').map((s) => s.start)).toEqual([at('2026-10-20T17:00'), at('2026-10-22T17:00'), at('2026-10-24T11:00')]);

    const evening = (quote: string) => rows([item({ start: at('2026-10-24T18:00'), end: at('2026-10-24T21:00'), quote })], input)[0];
    expect(matchRow(evening('Your Saturday shift moved to the evening'), input, TZ).kind).toBe('moves-shift');
    expect(matchRow(evening('Can you also do Saturday evening?'), input, TZ).kind).toBe('new');
  });
});

describe('adding the rows to the plan', () => {
  it('adds a new deadline with a stable email id, no weight, and the due time in UTC', () => {
    const input = testInput();
    const [row] = rows([deadline()], input);
    const first = applyEmailRows(input, [row], TZ);
    const again = applyEmailRows(input, rows([deadline()], input), TZ);
    const added = first.input.courses[0].deliverables;
    expect(added).toEqual([
      { id: `email:${stableHash('c1|quiz 3|2026-11-05')}`, courseId: 'c1', title: 'Quiz 3', type: 'quiz', due: at('2026-11-05T23:59'), weightPct: 0, status: 'scheduled' },
    ]);
    expect(again.input.courses[0].deliverables[0].id).toBe(added[0].id);
    expect(first.items[0].change).toEqual({ type: 'edit_deliverable', deliverable: added[0] });
    expect(input.courses[0].deliverables).toEqual([]);
  });

  it('moves an existing deadline, keeping its id, weight and type (a TBA one becomes scheduled)', () => {
    const input = withDeliverables();
    const [quiz, final] = rows([deadline({ title: 'Quiz 2', start: at('2026-11-05T10:00'), allDay: false }), deadline({ title: 'Final exam', deliverableType: 'final', start: at('2026-12-14T09:00'), allDay: false })], input);
    const { input: next, items } = applyEmailRows(input, [quiz, final], TZ);
    expect(next.courses[0].deliverables).toEqual([QUIZ_1, { ...QUIZ_2, due: at('2026-11-05T10:00') }, { ...FINAL, due: at('2026-12-14T09:00'), status: 'scheduled' }]);
    expect(items.map((i) => i.movedFrom)).toEqual([QUIZ_2.due, null]);
    expect(appliedLine(items[0], TZ)).toBe('Deadline: FNCE 341 Quiz 2, due Thu, Nov 5, 10 am (moved from Thu, Oct 29)');
  });

  it('adds events and shifts; a shift is confirmed only when its week already has a roster', () => {
    const input = testInput();
    const picked = rows(
      [
        item({ kind: 'event', title: 'Interview with ATB', start: at('2026-10-23T14:00'), end: at('2026-10-23T14:45') }),
        item(), // week 7: no roster yet, so it comes on top of the usual week
        item({ start: at('2026-10-29T17:00'), end: at('2026-10-29T21:00') }), // week 8 has a roster
        item({ title: 'Unticked', start: at('2026-10-30T17:00'), end: at('2026-10-30T21:00') }),
      ],
      input,
    );
    picked[3].include = false;
    const { input: next, items } = applyEmailRows(input, picked, TZ);
    expect(next.oneOffEvents.at(-1)).toEqual({ id: expect.stringMatching(/^email:/), title: 'Interview with ATB', start: at('2026-10-23T14:00'), end: at('2026-10-23T14:45') });
    const added = next.shifts.filter((s) => s.id.startsWith('email:'));
    expect(added).toEqual([
      { id: expect.stringMatching(/^email:/), jobLabel: 'Cafe', offCampus: true, start: at('2026-10-22T17:00'), end: at('2026-10-22T21:00'), confirmed: false },
      { id: expect.stringMatching(/^email:/), jobLabel: 'Cafe', offCampus: true, start: at('2026-10-29T17:00'), end: at('2026-10-29T21:00'), confirmed: true },
    ]);
    expect(items.map((i) => i.change.type)).toEqual(['add_event', 'add_shift', 'add_shift']);
    expect(appliedLine(items[1], TZ)).toBe('Shift: Cover shift, Thu, Oct 22, 5 – 9 pm');
    expect(input.shifts).toHaveLength(1);
  });

  it('uses "Work" (off campus) when the student has no job listed', () => {
    const input = { ...testInput(), shiftPatterns: [], shifts: [] };
    const { input: next } = applyEmailRows(input, rows([item()], input), TZ);
    expect(next.shifts[0]).toMatchObject({ jobLabel: 'Work', offCampus: true, confirmed: false });
  });

  it('explains one item with its own change, and several with one summary', () => {
    const input = testInput();
    const one = applyEmailRows(input, rows([item()], input), TZ).items;
    expect(explainChange(one)).toBe(one[0].change);
    const many = applyEmailRows(input, rows([item(), deadline(), item({ kind: 'event', title: 'Interview', start: at('2026-10-23T14:00'), end: at('2026-10-23T15:00') })], input), TZ).items;
    expect(explainChange(many)).toEqual({
      type: 'add_event',
      event: { id: 'email:summary', title: '3 items from an email: Cover shift, FNCE 341 Quiz 3 and Interview', start: at('2026-10-22T17:00'), end: at('2026-11-05T23:59') },
    });
    expect(explainChange([])).toBeNull();
  });
});
