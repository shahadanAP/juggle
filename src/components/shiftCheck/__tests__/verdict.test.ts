import { describe, expect, it } from 'vitest';
import { buildPlanSchedule } from '../../../lib/engine';
import type { PlannerInput, RebalanceDiff, Shift, WeekLoad } from '../../../types';
import { testInput } from '../../week/__tests__/weekFixture';
import { replyRequest, replyTemplate } from '../reply';
import { BLOCK_FRI, BLOCK_THU } from '../../week/__tests__/weekFixture';
import { alternatives, clashes, displacedBy, shiftChange, simulate, verdict, weekDiff, type ShiftSim } from '../verdict';

// Week 7 of the fixture is Oct 19–25, 2026, in America/Denver (UTC-6 then).
const WEEK = '2026-10-19';
const shift = (start: string, end: string, extra: Partial<Shift> = {}): Shift => ({
  id: 'ask',
  jobLabel: 'Cafe',
  offCampus: true,
  start,
  end,
  confirmed: false,
  ...extra,
});
/** Fri Oct 23, 6–10 pm: clear of every fixed thing in the fixture. */
const FRI = shift('2026-10-24T00:00:00Z', '2026-10-24T04:00:00Z');

const week = (patch: Partial<WeekLoad> = {}): WeekLoad => ({
  weekStart: WEEK,
  weekNumber: 7,
  capacityH: 40,
  demandH: 20,
  load: 0.5,
  status: 'green',
  confidence: 'estimated',
  sameDayFlags: [],
  offCampusH: 11,
  overWorkCap: false,
  topItems: [],
  ...patch,
});
const noDiff = (): RebalanceDiff => ({ moved: [], added: [], removed: [], protectedTouched: false });
const sim = (after: Partial<WeekLoad> = {}, extra: Partial<ShiftSim> = {}): ShiftSim => ({
  before: [week()],
  after: [week(after)],
  diff: noDiff(),
  unplacedH: 0,
  displaced: [],
  ...extra,
});
const withMidterm = (): PlannerInput => {
  const input = testInput();
  input.courses[0].deliverables = [
    { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T00:00:00Z', weightPct: 30, status: 'scheduled' },
  ];
  return input;
};

describe('clashes (hard No)', () => {
  const input = testInput();
  it('finds a class meeting', () => {
    // Mon Oct 19, 10:30 am – 2 pm overlaps FNCE 341 at 10–11:15.
    expect(clashes(input, shift('2026-10-19T16:30:00Z', '2026-10-19T20:00:00Z'))).toEqual(['It overlaps your FNCE 341 class (10 – 11:15 am).']);
  });
  it('skips a biweekly class in its off week and every class in a break week', () => {
    // Week 8 (Oct 26): the biweekly Wed class doesn't meet.
    expect(clashes(input, shift('2026-10-28T20:00:00Z', '2026-10-28T23:00:00Z'))).toEqual([]);
    // Nov 9 is a break week (UTC-7 by then in Denver): Mon 10 am is free.
    expect(clashes(input, shift('2026-11-09T17:00:00Z', '2026-11-09T21:00:00Z'))).toEqual([]);
  });
  it('finds protected time, another shift and an event', () => {
    expect(clashes(input, shift('2026-10-25T21:00:00Z', '2026-10-26T00:00:00Z'))).toEqual(['It overlaps Sunday family time, which you protected.']);
    expect(clashes(input, shift('2026-10-27T23:30:00Z', '2026-10-28T01:00:00Z'))[0]).toMatch(/^You're already working Cafe then/);
    expect(clashes(input, shift('2026-10-22T20:00:00Z', '2026-10-22T23:00:00Z'))).toEqual(['It overlaps Dentist (3 – 4 pm).']);
  });
  it('finds an exam sitting', () => {
    // The midterm starts Wed Oct 21 at 6 pm and runs 2 h.
    expect(clashes(withMidterm(), shift('2026-10-22T01:00:00Z', '2026-10-22T03:00:00Z'))).toEqual(['It overlaps your FNCE 341 Midterm (Wed, Oct 21, 6 pm).']);
  });
});

describe('verdict', () => {
  it('is a Yes when it fits and nothing moves', () => {
    expect(verdict(FRI, testInput(), sim())).toEqual({ level: 'yes', reasons: ['It fits. Nothing in your plan moves.'] });
  });

  it('is a Yes, but when study moves and the week stays on track', () => {
    const displaced = [
      { title: 'FNCE 341 midterm prep', hours: 2 },
      { title: 'RBC application', hours: 1 },
    ];
    const v = verdict(FRI, testInput(), sim({ status: 'amber', load: 0.9 }, { displaced }));
    expect(v.level).toBe('yes_but');
    expect(v.reasons).toEqual([
      'It moves 3 h of study planned then (FNCE 341 midterm prep and RBC application) to other times.',
      'The week gets tight, but it still fits.',
      'The week stays on track.',
    ]);
  });

  it('is Risky when the week turns overloaded, hours go unplaced, or a deadline is a day away', () => {
    expect(verdict(FRI, testInput(), sim({ status: 'red', load: 1.1 }))).toEqual({ level: 'risky', reasons: ['That week would turn overloaded: more work than free time.'] });
    expect(verdict(FRI, testInput(), { ...sim({ status: 'red' }), before: [week({ status: 'red' })] }).reasons[0]).toBe('That week is already overloaded, and this adds to it.');
    expect(verdict(FRI, testInput(), sim({}, { unplacedH: 2 })).reasons).toEqual(["2 h of study wouldn't fit anywhere before it's due."]);
    const input = testInput();
    input.courses[0].deliverables = [{ id: 'a', courseId: 'c1', title: 'Case 2', type: 'case_report', due: '2026-10-24T18:00:00Z', weightPct: 10, status: 'scheduled' }];
    expect(verdict(FRI, input, sim())).toEqual({ level: 'risky', reasons: ['FNCE 341 Case 2 is due within a day of it (Sat, Oct 24, 12 pm).'] });
  });

  it('ignores ungraded or finished items when looking for a deadline', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'a', courseId: 'c1', title: 'Practice quiz', type: 'quiz', due: '2026-10-24T18:00:00Z', weightPct: 0, status: 'scheduled' },
      { id: 'b', courseId: 'c1', title: 'Case 1', type: 'case_report', due: '2026-10-24T18:00:00Z', weightPct: 10, status: 'done' },
    ];
    expect(verdict(FRI, input, sim()).level).toBe('yes');
  });

  it('is a No over the 24 h off-campus limit, and only for off-campus work', () => {
    const over = sim({ overWorkCap: true, offCampusH: 27 });
    expect(verdict(FRI, testInput(), over)).toEqual({
      level: 'no',
      reasons: ['It takes your off-campus work to 27 h that week, over the 24 h limit for international students while classes are on.'],
    });
    expect(verdict({ ...FRI, offCampus: false }, testInput(), over).level).toBe('yes');
  });

  it('puts the clash first and keeps the risks after it', () => {
    const v = verdict(shift('2026-10-19T16:30:00Z', '2026-10-19T20:00:00Z'), testInput(), sim({ status: 'red' }));
    expect(v.level).toBe('no');
    expect(v.reasons).toEqual(['It overlaps your FNCE 341 class (10 – 11:15 am).', 'That week would turn overloaded: more work than free time.']);
  });
});

describe('what the shift displaces', () => {
  it('counts only the study planned during the shift, and only the part it covers', () => {
    // BLOCK_THU is Thu 2–3 pm; a 2:30–6 pm shift takes half of it. BLOCK_FRI (Fri 9 am) is untouched.
    const thu = shift('2026-10-22T20:30:00Z', '2026-10-23T00:00:00Z');
    expect(displacedBy({ blocks: [BLOCK_THU, BLOCK_FRI], unplaced: [], options: [] }, thu)).toEqual([{ title: 'FNCE 341 midterm prep', hours: 0.5 }]);
    expect(displacedBy({ blocks: [{ ...BLOCK_THU, done: true }], unplaced: [], options: [] }, thu)).toEqual([]);
  });

  it("keeps only the changes in the shift's week", () => {
    const other = { start: '2026-11-03T15:00:00Z', end: '2026-11-03T16:00:00Z' };
    const diff = {
      moved: [
        { blockId: 'a', title: 'A', from: { start: BLOCK_THU.start, end: BLOCK_THU.end }, to: other },
        { blockId: 'b', title: 'B', from: other, to: { ...other, start: '2026-11-04T15:00:00Z' } },
      ],
      added: [],
      removed: [],
      protectedTouched: false,
    };
    expect(weekDiff(diff, FRI, 'America/Denver').moved.map((m) => m.blockId)).toEqual(['a']);
  });
});

describe('taking it', () => {
  it('keeps the usual shifts counting in a week without a roster', () => {
    const input = testInput();
    const change = shiftChange(input, FRI);
    expect(change.type === 'add_shift' && change.shift.confirmed).toBe(false);
    // Week 8 has a confirmed roster, so the new shift joins it.
    const later = shiftChange(input, shift('2026-10-31T00:00:00Z', '2026-10-31T04:00:00Z'));
    expect(later.type === 'add_shift' && later.shift.confirmed).toBe(true);
  });

  it('simulates without changing the plan, and finds other times that fit', () => {
    const input = testInput();
    const now = '2026-10-19T14:00:00Z';
    const schedule = buildPlanSchedule(input, { from: now });
    const frozen = JSON.stringify({ input, schedule });
    const s = simulate(input, schedule, FRI, now);
    expect(s.after.find((w) => w.weekStart === WEEK)?.offCampusH).toBeGreaterThan(s.before.find((w) => w.weekStart === WEEK)?.offCampusH ?? 0);
    const others = alternatives(input, schedule, FRI, now);
    expect(others.length).toBeGreaterThan(0);
    expect(others.length).toBeLessThanOrEqual(2);
    for (const o of others) {
      expect(clashes(input, o.shift)).toEqual([]);
      expect(['yes', 'yes_but']).toContain(o.verdict.level);
      expect(Date.parse(o.shift.end) - Date.parse(o.shift.start)).toBe(4 * 3_600_000);
      expect(o.shift.start).not.toBe(FRI.start);
    }
    expect(JSON.stringify({ input, schedule })).toBe(frozen);
  });
});

describe('reply template', () => {
  const tz = 'America/Denver';
  it('says yes, no, or offers other times, with no reasons', () => {
    expect(replyTemplate(replyRequest('yes', FRI, tz)).body).toBe('Hi, yes, I can work Fri, Oct 23, 6 – 10 pm. See you then!');
    expect(replyTemplate(replyRequest('no', FRI, tz)).body).toBe("Hi, thanks for asking. I can't make Fri, Oct 23, 6 – 10 pm, sorry. Let me know if another time comes up.");
    const sat = shift('2026-10-24T16:00:00Z', '2026-10-24T20:00:00Z');
    const sun = shift('2026-10-25T16:00:00Z', '2026-10-25T20:00:00Z');
    const req = replyRequest('other_time', FRI, tz, [sat, sun]);
    expect(req).toEqual({
      kind: 'shift_reply',
      context: { answer: 'other_time', shift: 'Fri, Oct 23, 6 – 10 pm', job: 'Cafe', otherTimes: 'Sat, Oct 24, 10 am – 2 pm or Sun, Oct 25, 10 am – 2 pm' },
    });
    expect(replyTemplate(req).body).toBe(
      "Hi, thanks for asking. I can't make Fri, Oct 23, 6 – 10 pm, but I could work Sat, Oct 24, 10 am – 2 pm or Sun, Oct 25, 10 am – 2 pm instead. Would one of those work?",
    );
  });
});
