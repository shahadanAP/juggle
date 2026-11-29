import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, PlannerInput, ScheduleResult, UserState } from '../../../types';

const engine = vi.hoisted(() => ({ buildPlanSchedule: vi.fn() }));
vi.mock('../../../lib/engine', async () => {
  const later = await import('../../../lib/__preview__/mocksLater');
  return {
    buildPlanSchedule: engine.buildPlanSchedule,
    deliverablesFromCalendar: later.deliverablesFromCalendar,
    parseICS: later.parseICS,
    isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  };
});

import { testInput } from '../../week/__tests__/weekFixture';
import { arrowStep, clampRect, defaultRect, edgePercent, encodeUnder, isWholePhoto, moveRect, resizeRect, withEdgePercent } from '../crop';
import {
  blankD2lRow,
  d2lErrors,
  eventsFromIcsText,
  eventsFromResponse,
  findExisting,
  mergeIntoCourses,
  mergeRows,
  needsWeight,
  normTitle,
  readCalendar,
  removeAdded,
  stripCode,
  weightTotals,
} from '../d2lModel';
import { normaliseFeedUrl, normaliseWebUrl, safeHttpUrl } from '../links';
import { diffSchedules, planChange, replan, taskHours } from '../planChange';
import { applicationFromDraft, blankPosting, defaultApplyBy, draftFromPosting, postingErrors, sameApplication, splitMaterials } from '../postingModel';
import { blankRosterRow, confirmedShifts, isOvernight, manualRows, otherShifts, rosterErrors, rowsFromRoster, weekFromQuery, type RosterRow } from '../rosterModel';

const TZ = 'America/Denver'; // still changes clocks; Alberta stays on UTC-6 from Nov 2026
const SIZE = { w: 1000, h: 500 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z')); // Tue of week 7
});
afterEach(() => {
  vi.useRealTimers();
  engine.buildPlanSchedule.mockReset();
});

describe('crop geometry', () => {
  it('starts as a full-width band and stays inside the photo', () => {
    expect(defaultRect(SIZE)).toEqual({ x: 0, y: 200, w: 1000, h: 100 });
    expect(moveRect({ x: 0, y: 200, w: 400, h: 100 }, 5000, -5000, SIZE)).toEqual({ x: 600, y: 0, w: 400, h: 100 });
    expect(clampRect({ x: -5, y: -5, w: 9999, h: 0 }, SIZE)).toEqual({ x: 0, y: 0, w: 1000, h: 10 });
  });

  it('resizes from a corner while the opposite corner stays put', () => {
    const r = { x: 100, y: 100, w: 200, h: 100 };
    expect(resizeRect(r, 'nw', 50, 20, SIZE)).toEqual({ x: 150, y: 120, w: 150, h: 80 });
    expect(resizeRect(r, 'se', 5000, 5000, SIZE)).toEqual({ x: 100, y: 100, w: 900, h: 400 });
    // Dragging past the opposite corner stops at the smallest size.
    expect(resizeRect(r, 'nw', 5000, 5000, SIZE)).toEqual({ x: 280, y: 190, w: 20, h: 10 });
  });

  it('supports numbers and arrow keys', () => {
    const r = withEdgePercent(defaultRect(SIZE), 'height', 10, SIZE);
    expect(edgePercent(r, 'height', SIZE)).toBe(10);
    expect(edgePercent(withEdgePercent(r, 'top', 99, SIZE), 'top', SIZE)).toBe(90);
    expect(withEdgePercent({ x: 500, y: 0, w: 100, h: 100 }, 'width', 100, SIZE).w).toBe(500);
    expect(arrowStep('ArrowRight', false, SIZE)).toEqual([10, 0]);
    expect(arrowStep('ArrowUp', true, SIZE)).toEqual([0, -25]);
    expect(arrowStep('a', false, SIZE)).toBeNull();
    expect(isWholePhoto({ x: 0, y: 0, ...SIZE }, SIZE)).toBe(true);
    expect(isWholePhoto(defaultRect(SIZE), SIZE)).toBe(false);
  });

  it('re-encodes until the image fits, and gives up when nothing does', () => {
    const encode = vi.fn((scale: number, quality: number) => 'x'.repeat(Math.round(1000 * scale * quality)));
    expect(encodeUnder(600, encode)?.length).toBe(600);
    expect(encodeUnder(10, encode)).toBeNull();
    expect(encodeUnder(100, () => '')).toBeNull();
  });
});

describe('links', () => {
  it('only lets http(s) links through', () => {
    expect(safeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'example.com', '', null, 'https://user:pw@example.com']) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
    expect(normaliseWebUrl('careers.example.com/x')).toBe('https://careers.example.com/x');
    expect(normaliseWebUrl('javascript:alert(1)')).toBeNull();
    expect(normaliseWebUrl('not a link')).toBeNull();
    expect(normaliseFeedUrl('webcal://d2l.example.ca/feed?token=1')).toBe('https://d2l.example.ca/feed?token=1');
    expect(normaliseFeedUrl('http://d2l.example.ca/feed')).toBeNull();
  });
});

describe('roster rows', () => {
  const input = testInput();
  const row = (patch: Partial<RosterRow>): RosterRow => ({ ...blankRosterRow('2026-10-20'), ...patch });

  it('opens on ?week= when it is in the term, else this week', () => {
    expect(weekFromQuery('2026-11-18', input)).toBe('2026-11-16');
    expect(weekFromQuery('2027-03-01', input)).toBe('2026-10-19');
    expect(weekFromQuery('nonsense', input)).toBe('2026-10-19');
    expect(weekFromQuery(null, input)).toBe('2026-10-19');
  });

  it('blanks anything unreadable or outside the week', () => {
    const rows = rowsFromRoster(
      {
        shifts: [
          { date: '2026-10-21', start: '9:00', end: '17:00:00', confidence: 0.95 },
          { date: '2026-10-28', start: '25:00', end: 'late', confidence: 0.4 },
        ],
        warnings: [],
      },
      '2026-10-19',
    );
    expect(rows[0]).toMatchObject({ date: '2026-10-21', start: '09:00', end: '17:00', confidence: 0.95 });
    expect(rows[1]).toMatchObject({ date: '', start: '', end: '', confidence: 0.4 });
    const errors = rosterErrors(rows, [], '2026-10-19');
    expect(errors[`${rows[1].key}.date`]).toBe('Pick a day in this week.');
    expect(errors[`${rows[1].key}.start`]).toBe('Enter a start time.');
  });

  it('allows overnight shifts, and catches overlaps and equal times', () => {
    const night = row({ start: '22:00', end: '02:00' });
    expect(isOvernight(night)).toBe(true);
    expect(rosterErrors([night], [], '2026-10-19')).toEqual({});
    const clash = row({ date: '2026-10-21', start: '01:00', end: '05:00' });
    expect(rosterErrors([night, clash], [], '2026-10-19')).toEqual({ [`${clash.key}.start`]: 'This overlaps another shift above.' });
    const same = row({ start: '09:00', end: '09:00' });
    expect(Object.keys(rosterErrors([same], [], '2026-10-19'))).toEqual([`${same.key}.end`]);
    expect(rosterErrors([], [], '2026-10-19').rows).toBeTruthy();
  });

  it('keeps other jobs, because confirming replaces the whole week', () => {
    const two: PlannerInput = { ...input, shiftPatterns: [...input.shiftPatterns, { day: 'FRI', start: '18:00', end: '20:00', jobLabel: 'Library', offCampus: false }] };
    const others = otherShifts(two, '2026-10-19', 'cafe ');
    expect(others).toHaveLength(1);
    expect(others[0]).toMatchObject({ estimated: true, keep: true, shift: { jobLabel: 'Library', offCampus: false, confirmed: true, start: '2026-10-24T00:00:00Z' } });

    const shifts = confirmedShifts([row({ start: '22:00', end: '02:00' })], others, two, '2026-10-19', 'Cafe', true);
    expect(shifts.map((s) => [s.jobLabel, s.start, s.end])).toEqual([
      ['Cafe', '2026-10-21T04:00:00Z', '2026-10-21T08:00:00Z'],
      ['Library', '2026-10-24T00:00:00Z', '2026-10-24T02:00:00Z'],
    ]);
    expect(confirmedShifts([row({})], others.map((o) => ({ ...o, keep: false })), two, '2026-10-19', 'Cafe', true)).toHaveLength(1);
  });

  it('fills in the usual shifts for "Type it in instead"', () => {
    expect(manualRows(input, '2026-10-19', 'Cafe').map((r) => [r.date, r.start, r.end])).toEqual([
      ['2026-10-20', '17:00', '21:00'],
      ['2026-10-24', '10:00', '17:00'],
    ]);
    expect(manualRows(input, '2026-10-19', 'New job')).toHaveLength(1);
  });
});

describe('posting form', () => {
  it('plans a posting without a deadline 21 days out and defaults to 2.5 h', () => {
    const d = draftFromPosting({ company: ' ATB ', role: 'Analyst', deadline: null, hours: 0, warnings: [] }, 'paste', '', TZ);
    expect(d).toMatchObject({ company: 'ATB', deadlineDate: '2026-11-10', deadlineTime: '23:59', hours: '2.5', rolling: true });
    expect(postingErrors(d)).toEqual({});
    expect(applicationFromDraft(d, TZ)).toMatchObject({ source: 'paste', stage: 'researching', hours: 2.5, deadline: '2026-11-11T06:59:00Z' });
  });

  it('shows the deadline in the student’s zone and keeps the link', () => {
    const d = draftFromPosting({ company: 'RBC', role: 'Intern', deadline: '2026-11-02T06:30:00Z', hours: 3, warnings: ['Check the date'] }, 'url', 'https://rbc.example.com/job', TZ);
    expect(d).toMatchObject({ deadlineDate: '2026-11-01', deadlineTime: '23:30', rolling: false, warnings: ['Check the date'] });
    expect(applicationFromDraft(d, TZ)).toMatchObject({ source: 'url', url: 'https://rbc.example.com/job', deadline: '2026-11-02T06:30:00Z' });
  });

  it('checks every field', () => {
    expect(Object.keys(postingErrors({ ...blankPosting('javascript:alert(1)'), hours: '' })).sort()).toEqual(['company', 'deadlineDate', 'hours', 'role', 'url']);
  });

  it('suggests applying in 2 days, or by the deadline when that comes first', () => {
    expect(defaultApplyBy('2026-10-20')).toBe('2026-10-22');
    expect(defaultApplyBy('2026-10-20', '2026-11-30')).toBe('2026-10-22');
    expect(defaultApplyBy('2026-10-20', '2026-10-21')).toBe('2026-10-21');
    expect(defaultApplyBy('2026-10-20', '2026-10-01')).toBe('2026-10-20');
    expect(blankPosting('', '2026-10-20').applyBy).toBe('2026-10-22');
  });

  it('keeps the summary, what to send and the apply-by day', () => {
    const d = draftFromPosting(
      { company: 'ATB', role: 'Analyst', deadline: '2026-11-21T06:59:00Z', hours: 2.5, warnings: [], summary: ' Summer analyst role. ', materials: ['Resume', 'Cover letter', 'resume'] },
      'paste',
      '',
      TZ,
    );
    expect(d).toMatchObject({ applyBy: '2026-10-22', summary: 'Summer analyst role.', materials: 'Resume, Cover letter' });
    const app = applicationFromDraft({ ...d, materials: 'Resume; cover letter,\ntranscript' }, TZ);
    expect(app).toMatchObject({ applyBy: '2026-10-22', summary: 'Summer analyst role.', materials: ['Resume', 'cover letter', 'transcript'] });
    // Cleared: plan any time before the deadline.
    expect(applicationFromDraft({ ...d, applyBy: '', summary: ' ', materials: '' }, TZ)).not.toHaveProperty('applyBy');
    expect(splitMaterials(' , ;')).toEqual([]);
  });

  it('an apply-by day must be from today up to the deadline', () => {
    const d = { ...draftFromPosting({ company: 'ATB', role: 'Analyst', deadline: '2026-11-21T06:59:00Z', hours: 2.5, warnings: [] }, 'paste', '', TZ) };
    expect(postingErrors({ ...d, applyBy: '2026-10-19' }, '2026-10-20').applyBy).toBe('Pick today or a later day.');
    expect(postingErrors({ ...d, applyBy: '2026-11-22' }, '2026-10-20').applyBy).toBe('Pick a day on or before the deadline.');
    expect(postingErrors({ ...d, applyBy: '2026-11-20' }, '2026-10-20')).toEqual({});
    expect(postingErrors({ ...d, applyBy: '' }, '2026-10-20')).toEqual({});
  });
});

describe('a posting that may already be in the plan', () => {
  const tz = 'America/Edmonton';
  const app = { id: 'a1', company: 'ATB Financial', role: 'Business Analyst Intern', deadline: '2027-02-13T05:59:00Z', hours: 2.5, stage: 'researching' as const, submittedAt: null, source: 'manual' as const };
  const input = { ...testInput(), applications: [app] } as PlannerInput;

  it('matches the same company when one role contains the other or the deadline day is the same', () => {
    expect(sameApplication(input, 'atb financial', 'Business Analyst Intern')).toBe(app);
    expect(sameApplication(input, 'ATB Financial', 'Summer 2027 Business Analyst Intern')).toBe(app);
    expect(sameApplication(input, 'ATB Financial', 'Data Intern', '2027-02-12', tz)).toBe(app);
  });

  it('leaves other jobs alone', () => {
    expect(sameApplication(input, 'ATB Financial', 'Data Intern', '2027-03-01', tz)).toBeNull();
    expect(sameApplication(input, 'TD Bank', 'Business Analyst Intern', '2027-02-12', tz)).toBeNull();
    expect(sameApplication(input, '', 'Business Analyst Intern')).toBeNull();
  });
});

describe('D2L rows', () => {
  const base = testInput();
  const input: PlannerInput = {
    ...base,
    courses: [
      {
        ...base.courses[0],
        deliverables: [{ id: 'c1:1', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-28T00:00:00Z', weightPct: 30, status: 'scheduled' }],
      },
    ],
  };
  const event = (uid: string, title: string, end: string) => ({ uid, title, start: end, end });
  const events = [
    event('1', 'FNCE 341 - Quiz 2', '2026-11-06T06:59:00Z'),
    event('2', 'FNCE 341 Midterm - Due', '2026-10-28T00:00:00Z'),
    event('3', 'FNCE 341 Quiz 1', '2026-10-02T05:59:00Z'),
    event('4', 'Campus food fair', '2026-11-01T18:00:00Z'),
    event('5', 'FNCE 341 - Quiz 2', '2026-11-06T06:59:00Z'),
  ];

  it('matches events, and leaves items in the plan, past or repeated unticked', () => {
    const read = readCalendar(events, input, TZ, '2026-10-20');
    expect(read.total).toBe(5);
    expect(read.unmatched).toEqual(['Campus food fair']);
    expect(read.rows.map((r) => [r.title, r.dueDate, r.dueTime, r.include])).toEqual([
      ['Quiz 1', '2026-10-01', '23:59', false],
      ['Midterm - Due', '2026-10-27', '18:00', false],
      ['Quiz 2', '2026-11-05', '23:59', true],
      ['Quiz 2', '2026-11-05', '23:59', false],
    ]);
    expect(read.rows[0].note).toBe('This date has passed.');
    expect(read.rows[1].note).toBe('Already in your plan as "Midterm".');
    expect(read.rows[3].note).toBe('Listed twice in the calendar.');
    expect(needsWeight(read.rows[2])).toBe(true);
    expect(needsWeight(read.rows[3])).toBe(false);
  });

  it('checks only ticked rows and merges without changing what is there', () => {
    const read = readCalendar(events, input, TZ, '2026-10-20');
    const rows = read.rows.map((r) => (r.include ? { ...r, weightPct: '10' } : { ...r, title: '' }));
    expect(d2lErrors(rows, input.courses)).toEqual({});
    expect(weightTotals(rows, input.courses)).toMatchObject([{ total: 40, adding: 1 }]);
    const merged = mergeRows(input, rows, TZ);
    expect(merged.added).toMatchObject([{ id: 'd2l:1', courseId: 'c1', title: 'Quiz 2', type: 'quiz', weightPct: 10, due: '2026-11-06T06:59:00Z' }]);
    expect(merged.input.courses[0].deliverables[0]).toBe(input.courses[0].deliverables[0]);
    expect(input.courses[0].deliverables).toHaveLength(1);
    // Importing again recognises it.
    expect(readCalendar(events, merged.input, TZ, '2026-10-20').rows.every((r) => !r.include)).toBe(true);
    expect(Object.keys(d2lErrors([blankD2lRow('c1')], input.courses))).toHaveLength(2);
  });

  it('compares titles without the course code or D2L wording', () => {
    expect(stripCode('FNCE341: Case report', 'FNCE 341')).toBe('Case report');
    expect(stripCode('FNCE 341', 'FNCE 341')).toBe('FNCE 341');
    expect(normTitle('FNCE-341 Case Report - Due', 'FNCE 341')).toBe('case report');
    const d = { ...input.courses[0].deliverables[0], id: 'x', title: 'Something else', type: 'quiz' as const };
    expect(findExisting(d, input.courses[0], TZ)).toBeNull();
  });

  it('works on draft courses too (setup), with its own wording for items already there', () => {
    const read = readCalendar(events, { courses: input.courses }, TZ, '2026-09-10', { existingLabel: 'Already in this course as' });
    expect(read.rows.find((r) => r.title === 'Midterm - Due')?.note).toBe('Already in this course as "Midterm".');
    // Nothing has passed yet in early September.
    expect(read.rows.find((r) => r.title === 'Quiz 1')).toMatchObject({ include: true, note: null });

    const merged = mergeIntoCourses(input.courses, [...read.rows, { ...blankD2lRow('gone'), title: 'Other course', dueDate: '2026-11-02', include: true }], TZ);
    expect(merged.added.map((d) => [d.title, d.weightPct])).toEqual([
      ['Quiz 1', 0],
      ['Quiz 2', 0],
    ]);
    expect(merged.courses[0].deliverables).toHaveLength(3);
    expect(merged.courses[0].deliverables[0]).toBe(input.courses[0].deliverables[0]);
    // Undo takes exactly those back out.
    expect(removeAdded(merged.courses, merged.added)[0].deliverables).toEqual(input.courses[0].deliverables);
  });

  it('reads a downloaded calendar file and rejects anything else', () => {
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:9\r\nSUMMARY:FNCE 341 Midterm\r\nDTSTART:20261110T010000Z\r\nDTEND:20261110T030000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
    expect(eventsFromIcsText(ics)).toMatchObject([{ uid: '9', title: 'FNCE 341 Midterm' }]);
    expect(() => eventsFromIcsText('%PDF-1.4')).toThrow();
  });

  it('reads a list or a wrapped list of events', () => {
    expect(eventsFromResponse({ events })).toHaveLength(5);
    expect(eventsFromResponse([{ title: 'A', start: '2026-10-01T00:00:00Z' }, null])).toMatchObject([{ end: '2026-10-01T00:00:00Z' }]);
    expect(eventsFromResponse({ ok: true })).toBeNull();
    expect(eventsFromResponse(null)).toBeNull();
  });
});

describe('replanning after an addition', () => {
  const block = (id: string, start: string, patch: Partial<PlanBlock> = {}): PlanBlock => ({
    id,
    taskId: id.split('#')[0],
    title: id,
    kind: 'study',
    start,
    end: start.replace(':00:00Z', ':50:00Z'),
    pinned: false,
    done: false,
    ...patch,
  });
  const now = '2026-10-20T16:00:00Z';
  const current: ScheduleResult = {
    blocks: [
      block('past#1', '2026-10-19T16:00:00Z'),
      block('done#1', '2026-10-22T16:00:00Z', { done: true }),
      block('pin#1', '2026-10-23T16:00:00Z', { pinned: true }),
      block('free#1', '2026-10-24T16:00:00Z'),
      block('carry:x#1', '2026-10-25T16:00:00Z'),
    ],
    unplaced: [{ taskId: 'carry:y', title: 'y', hours: 1, reason: 'full' }],
    options: [],
  };

  it('locks done, pinned and started blocks, and never drops carried-over work', () => {
    engine.buildPlanSchedule.mockImplementation((_i: PlannerInput, o: { locked: PlanBlock[] }) => ({
      // A scheduler that returns only its own blocks and doesn't know about carry tasks.
      blocks: o.locked.some((b) => b.id === 'free#1') ? [] : [block('free#1', '2026-10-26T16:00:00Z'), block('app:new#1', '2026-10-27T16:00:00Z')],
      unplaced: [],
      options: [],
    }));
    const next = replan(testInput(), current, now);
    expect(engine.buildPlanSchedule.mock.calls[0][1]).toMatchObject({ from: now });
    expect(engine.buildPlanSchedule.mock.calls[0][1].locked.map((b: PlanBlock) => b.id)).toEqual(['past#1', 'done#1', 'pin#1']);
    expect(next.blocks.map((b) => b.id)).toEqual(['past#1', 'done#1', 'pin#1', 'carry:x#1', 'free#1', 'app:new#1']);
    expect(next.unplaced.map((u) => u.taskId)).toEqual(['carry:y']);
    const diff = diffSchedules(current, next);
    expect(diff.moved.map((m) => m.blockId)).toEqual(['free#1']);
    expect(diff.added.map((b) => b.id)).toEqual(['app:new#1']);
    expect(diff.removed).toEqual([]);
    expect(taskHours(next, ['app:new'])).toMatchObject({ unplaced: 0, first: '2026-10-27T16:00:00Z' });
  });

  it('frees the future time of a graded item marked done, and keeps its past', () => {
    const base = testInput();
    const id = 'quiz-9';
    const quiz = { id, courseId: base.courses[0].id, title: 'Quiz 9', type: 'quiz' as const, due: '2026-10-27T06:59:00Z', weightPct: 5, status: 'scheduled' as const };
    const input = { ...base, courses: base.courses.map((c, i) => (i === 0 ? { ...c, deliverables: [...c.deliverables, quiz] } : c)) };
    const done = { ...input, courses: input.courses.map((c, i) => (i === 0 ? { ...c, deliverables: c.deliverables.map((d) => (d.id === id ? { ...d, status: 'done' as const } : d)) } : c)) };
    const withPrep: ScheduleResult = {
      blocks: [
        block(`prep:${id}#1`, '2026-10-19T16:00:00Z'), // past: kept
        block(`prep:${id}#2`, '2026-10-22T16:00:00Z', { pinned: true }), // future, pinned: goes
        block(`prep:${id}#3`, '2026-10-24T16:00:00Z'), // future: goes
        block(`carry:prep:${id}#1`, '2026-10-25T16:00:00Z'), // carried over: goes
        block('carry:x#1', '2026-10-25T18:00:00Z'), // other carried work: kept
      ],
      unplaced: [{ taskId: `carry:prep:${id}`, title: 'p', hours: 1, reason: 'full' }],
      options: [],
    };
    engine.buildPlanSchedule.mockImplementation(() => ({ blocks: [], unplaced: [], options: [] }));
    const next = replan(done, withPrep, now);
    expect(next.blocks.map((b) => b.id)).toEqual([`prep:${id}#1`, 'carry:x#1']);
    expect(next.unplaced).toEqual([]);
    // Without "done", its carried-over work is kept where it was, as before.
    expect(replan(input, withPrep, now).blocks.map((b) => b.id)).toContain(`carry:prep:${id}#1`);
  });

  it('builds a first schedule when there is none', () => {
    engine.buildPlanSchedule.mockReturnValue({ blocks: [], unplaced: [], options: [] });
    const input = testInput();
    const state = { input, schedule: null } as unknown as UserState;
    const change = planChange(state, { ...input, applications: [] }, now);
    expect(change.before).toEqual({ input, schedule: null });
    expect(engine.buildPlanSchedule).toHaveBeenCalledTimes(1);
  });
});
