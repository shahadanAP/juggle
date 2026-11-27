import { describe, expect, it } from 'vitest';
import type { ApplicationTask, PlanBlock, ScheduleResult } from '../../types/index.js';
import {
  applyPack,
  cohortStats,
  deliverablesFromCalendar,
  followUpsDue,
  moveStage,
  parseICS,
  recruitingPacks,
  retrospective,
  SAMPLE_PACK_TITLE,
} from '../index.js';
import { baseInput, course, deliverable, edm } from './fixture.js';

const app = (over: Partial<ApplicationTask> & { id: string }): ApplicationTask => ({
  company: 'ATB',
  role: 'Analyst',
  deadline: '2026-12-01T06:59:00Z',
  hours: 2.5,
  stage: 'researching',
  ...over,
});

// ---------- Task 7: pipeline ----------

describe('moveStage', () => {
  it('records the send time and clears plan hours when moving to applied', () => {
    const out = moveStage(app({ id: 'a' }), 'applied', '2026-11-20T18:00:00Z');
    expect(out).toMatchObject({ stage: 'applied', submittedAt: '2026-11-20T18:00:00Z', hours: 0 });
  });

  it('keeps an earlier send time', () => {
    const out = moveStage(app({ id: 'a', submittedAt: '2026-11-01T00:00:00Z' }), 'applied', '2026-11-20T18:00:00Z');
    expect(out.submittedAt).toBe('2026-11-01T00:00:00Z');
  });

  it('other stages only change the stage and never mutate the input', () => {
    const a = app({ id: 'a', stage: 'applied', submittedAt: '2026-11-01T00:00:00Z' });
    const out = moveStage(a, 'interview', '2026-11-20T18:00:00Z');
    expect(out).toEqual({ ...a, stage: 'interview' });
    expect(a.stage).toBe('applied');
  });
});

describe('followUpsDue', () => {
  const apps = [
    app({ id: 'old', stage: 'applied', submittedAt: '2026-11-20T15:00:00Z' }), // 7 days before the 27th
    app({ id: 'recent', stage: 'applied', submittedAt: '2026-11-21T15:00:00Z' }), // 6 days
    app({ id: 'noted', stage: 'applied', submittedAt: '2026-11-01T15:00:00Z', notes: 'Followed up by email' }),
    app({ id: 'interview', stage: 'interview', submittedAt: '2026-11-01T15:00:00Z' }),
    app({ id: 'oldest', stage: 'applied', submittedAt: '2026-11-02T15:00:00Z' }),
    app({ id: 'nodate', stage: 'applied' }),
  ];

  it('lists applied cards sent at least 7 days ago with no follow-up note, oldest first', () => {
    expect(followUpsDue(apps, '2026-11-27').map((a) => a.id)).toEqual(['oldest', 'old']);
  });

  it('recognises other spellings of follow-up', () => {
    const list = [app({ id: 'x', stage: 'applied', submittedAt: '2026-11-01T00:00:00Z', notes: 'follow-up sent Nov 9' })];
    expect(followUpsDue(list, '2026-11-27')).toEqual([]);
  });
});

// ---------- Task 8: D2L import ----------

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:evt-1@d2l',
  'SUMMARY:ACCT 217 - Assignment 2 due',
  'DTSTART:20261015T055900Z',
  'DTEND:20261015T055900Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:evt-2@d2l',
  'SUMMARY:FNCE341 Midterm Exam: chapters 1\\, 2 and',
  '  3',
  'DTSTART;TZID=America/Edmonton:20261021T183000',
  'DTEND;TZID=America/Edmonton:20261021T203000',
  'BEGIN:VALARM',
  'TRIGGER:-PT15M',
  'SUMMARY:Reminder',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:evt-3@d2l',
  'SUMMARY:MGST 217 Final Project',
  'DTSTART;VALUE=DATE:20261204',
  'DTEND;VALUE=DATE:20261205',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:evt-4@d2l',
  'SUMMARY:Club social',
  'DTSTART:20261001T010000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:evt-5@d2l',
  'STATUS:CANCELLED',
  'SUMMARY:ACCT 217 Quiz (cancelled)',
  'DTSTART:20261002T010000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseICS', () => {
  const events = parseICS(ICS);

  it('reads UTC, TZID and all-day times, folded lines and escapes; skips cancelled events', () => {
    expect(events).toEqual([
      { uid: 'evt-4@d2l', title: 'Club social', start: '2026-10-01T01:00:00Z', end: '2026-10-01T01:00:00Z' },
      { uid: 'evt-1@d2l', title: 'ACCT 217 - Assignment 2 due', start: '2026-10-15T05:59:00Z', end: '2026-10-15T05:59:00Z' },
      {
        uid: 'evt-2@d2l',
        title: 'FNCE341 Midterm Exam: chapters 1, 2 and 3',
        start: edm('2026-10-21T18:30'),
        end: edm('2026-10-21T20:30'),
      },
      { uid: 'evt-3@d2l', title: 'MGST 217 Final Project', start: edm('2026-12-04T00:00'), end: edm('2026-12-04T23:59') },
    ]);
  });

  it('ignores text outside events and returns [] for junk', () => {
    expect(parseICS('hello')).toEqual([]);
    expect(parseICS('')).toEqual([]);
  });

  it('falls back to Edmonton for an unknown TZID', () => {
    const [e] = parseICS('BEGIN:VEVENT\nUID:x\nSUMMARY:t\nDTSTART;TZID=Mountain Standard Time:20261021T120000\nEND:VEVENT');
    expect(e?.start).toBe(edm('2026-10-21T12:00'));
  });
});

describe('deliverablesFromCalendar', () => {
  const courses = [
    course({ id: 'acct', code: 'ACCT 217' }),
    course({ id: 'fnce', code: 'FNCE 341' }),
    course({ id: 'mgst', code: 'MGST 217' }),
  ];

  it('matches course codes in titles, guesses the type and sets weight 0', () => {
    const out = deliverablesFromCalendar(parseICS(ICS), courses);
    expect(out.map((d) => [d.id, d.courseId, d.type, d.weightPct, d.status])).toEqual([
      ['d2l:evt-1@d2l', 'acct', 'assignment', 0, 'scheduled'],
      ['d2l:evt-2@d2l', 'fnce', 'midterm', 0, 'scheduled'],
      ['d2l:evt-3@d2l', 'mgst', 'project', 0, 'scheduled'],
    ]);
    expect(out[0]?.due).toBe('2026-10-15T05:59:00Z');
  });

  it('guesses quiz, case and final from keywords and does not match a longer number', () => {
    const ev = (title: string) => ({ uid: title, title, start: '2026-10-01T00:00:00Z', end: '2026-10-01T00:00:00Z' });
    const out = deliverablesFromCalendar([ev('ACCT 217 Quiz 3'), ev('ACCT 217 Case report'), ev('ACCT 217 Final exam'), ev('ACCT 2170 Lab')], courses);
    expect(out.map((d) => d.type)).toEqual(['quiz', 'case_report', 'final']);
  });
});

// ---------- Task 9: recruiting packs ----------

describe('recruitingPacks / applyPack', () => {
  it('shows one clearly labelled sample pack while packs.json has no real ones', () => {
    const packs = recruitingPacks();
    expect(packs).toHaveLength(1);
    expect(packs[0]?.title).toBe(SAMPLE_PACK_TITLE);
    for (const i of packs[0]!.items) expect(i.sourceUrl).toMatch(/^https:\/\//);
  });

  it('adds items as researching applications from the pack, without duplicates', () => {
    const pack = recruitingPacks()[0]!;
    const first = pack.items[0]!;
    const input = baseInput({ applications: [app({ id: 'mine', company: first.company.toUpperCase(), role: first.role })] });
    const once = applyPack(input, pack.id);
    expect(once.applications).toHaveLength(pack.items.length);
    const added = once.applications.slice(1);
    for (const a of added) expect(a).toMatchObject({ source: 'pack', stage: 'researching', hours: 2.5 });
    expect(applyPack(once, pack.id)).toBe(once);
  });

  it('an unknown pack changes nothing', () => {
    const input = baseInput();
    expect(applyPack(input, 'nope')).toBe(input);
  });
});

// ---------- Task 10: retrospective ----------

const block = (id: string, taskId: string, start: string, end: string, done = false): PlanBlock => ({
  id,
  taskId,
  title: id,
  kind: 'study',
  start,
  end,
  pinned: false,
  done,
});

describe('retrospective', () => {
  const d1 = deliverable({ id: 'm1', courseId: 'c1', type: 'midterm', weightPct: 50 });
  const d2 = deliverable({ id: 'a1', courseId: 'c1', type: 'assignment', weightPct: 50 });
  const schedule: ScheduleResult = {
    blocks: [
      block('b1', 'prep:m1', '2026-10-05T15:00:00Z', '2026-10-05T17:00:00Z', true), // 2 h done
      block('b2', 'prep:m1', '2026-10-06T15:00:00Z', '2026-10-06T17:00:00Z'), // 2 h partial
      block('b3', 'prep:a1', '2026-10-07T15:00:00Z', '2026-10-07T16:00:00Z'), // 1 h skipped
      block('b4', 'prep:a1', '2026-12-01T15:00:00Z', '2026-12-01T16:00:00Z'), // future: not counted
    ],
    unplaced: [],
    options: [],
  };
  const input = baseInput({
    courses: [course({ id: 'c1', targetBand: 'B', deliverables: [d1, d2] })],
    grades: [{ deliverableId: 'm1', scorePct: 80 }],
    goals: [
      { id: 'g1', type: 'career', title: '2 applications', target: '2 applications', priority: 1, endDate: '2026-11-30' },
      { id: 'g2', type: 'academic', title: 'B average', target: '3.0 GPA', priority: 2, endDate: '2026-12-11' },
      { id: 'g3', type: 'personal', title: 'Sundays off', target: '4 hours every Sunday', priority: 3, endDate: '2026-12-11' },
    ],
    applications: [app({ id: 'x', stage: 'applied', submittedAt: '2026-10-01T00:00:00Z' })],
    weeklyReviews: [
      { weekStart: '2026-10-05', results: { b1: 'done', b2: 'partial', b3: 'skipped' }, actualHours: { 'prep:m1': 5 } },
    ],
  });

  it('counts hours up to the latest report, partial as half', () => {
    const r = retrospective(input, schedule);
    expect(r.plannedH).toBe(5);
    expect(r.doneH).toBe(3);
    expect(r.completionPct).toBe(60);
  });

  it('gives each goal a hit/miss and a one-line note', () => {
    const r = retrospective(input, schedule);
    expect(r.goals).toEqual([
      { goalId: 'g1', title: '2 applications', hit: false, note: '1 of 2 applications sent.' },
      { goalId: 'g2', title: 'B average', hit: true, note: '1 of 1 graded course at or above the target band.' },
      { goalId: 'g3', title: 'Sundays off', hit: false, note: 'No protected time was set this term.' },
    ]);
  });

  it('compares planned and actual hours per kind of work from the reviews', () => {
    expect(retrospective(input, schedule).estimateAccuracy).toEqual([{ key: 'midterm', plannedH: 4, actualH: 5 }]);
  });

  it('counts answered blocks the plan no longer holds at its usual block length', () => {
    // The plan only has b4 (1 h, an a1 prep block), as after a rebuild from today.
    const future = { ...schedule, blocks: [schedule.blocks[3]!] };
    const withCheckin = { ...input, weeklyReviews: [], checkins: [{ date: '2026-10-20', results: { 'prep:m1#1': 'done' as const, 'prep:a1#2': 'partly' as const } }] };
    const r = retrospective(withCheckin, future);
    expect(r.plannedH).toBe(2);
    expect(r.doneH).toBe(1.5);
    expect(r.completionPct).toBe(75);
  });

  it('is empty before anything is reported', () => {
    const r = retrospective(baseInput(), { ...schedule, blocks: schedule.blocks.map((b) => ({ ...b, done: false })) });
    expect([r.plannedH, r.doneH, r.completionPct, r.estimateAccuracy]).toEqual([0, 0, 0, []]);
  });
});

// ---------- Task 11: cohortStats ----------

describe('cohortStats', () => {
  const member = (onTrack: boolean, crunchWeeks: string[] = []) => ({ onTrack, crunchWeeks });

  it('shows no numbers for a group under 10', () => {
    expect(cohortStats('c', Array.from({ length: 9 }, () => member(true, ['2026-11-16'])))).toEqual({
      cohortId: 'c',
      members: 9,
      onTrackPct: null,
      crunchWeeks: [],
    });
  });

  it('reports the on-track share and weeks where at least 30% are red', () => {
    const members = [
      ...Array.from({ length: 3 }, () => member(false, ['2026-11-16', '2026-11-16'])), // 3 of 10 = 30%
      ...Array.from({ length: 2 }, () => member(true, ['2026-11-23'])), // 20%: not a group crunch
      ...Array.from({ length: 5 }, () => member(true)),
    ];
    expect(cohortStats('c', members)).toEqual({ cohortId: 'c', members: 10, onTrackPct: 70, crunchWeeks: ['2026-11-16'] });
  });
});
