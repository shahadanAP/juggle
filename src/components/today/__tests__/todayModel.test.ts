import { describe, expect, it } from 'vitest';
import type { CheckIn, PlanBlock, RebalanceResult, ScheduleResult } from '../../../types';
import { testInput } from '../../week/__tests__/weekFixture';
import { addDays, blocksOn, carryLine, carrySummary, checkinNow, dueOn, isEvening, missedCheckins } from '../todayModel';

const TZ = 'America/Denver'; // still changes clocks

function block(id: string, start: string, hours = 1, extra: Partial<PlanBlock> = {}): PlanBlock {
  const end = new Date(Date.parse(start) + hours * 3_600_000).toISOString().replace('.000Z', 'Z');
  return { id, taskId: id.split('#')[0], title: id, kind: 'study', start, end, pinned: false, done: false, ...extra };
}

const schedule = (...blocks: PlanBlock[]): ScheduleResult => ({ blocks, unplaced: [], options: [] });
const noon = (date: string, id = `prep:${date}#1`) => block(id, `${date}T18:00:00Z`);

describe('days', () => {
  it('groups blocks by local day, including late evening (next day in UTC)', () => {
    const late = block('late#1', '2026-10-21T04:00:00Z'); // Tue Oct 20, 10 pm
    expect(blocksOn(schedule(late), '2026-10-20', TZ)).toEqual([late]);
    expect(blocksOn(schedule(late), '2026-10-21', TZ)).toEqual([]);
  });

  it('knows evening and the day after, across the clock change', () => {
    expect(isEvening('2026-10-31T23:00:00Z', TZ)).toBe(true); // 5 pm MDT
    expect(isEvening('2026-11-01T23:00:00Z', TZ)).toBe(false); // 4 pm MST
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  });

  it('lists graded items and unsent applications due on a day', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'd1', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T00:00:00Z', weightPct: 30, status: 'scheduled' },
      { id: 'd2', courseId: 'c1', title: 'Old', type: 'quiz', due: '2026-10-22T00:00:00Z', weightPct: 5, status: 'done' },
    ];
    input.applications = [
      { id: 'a1', company: 'RBC', role: 'Analyst', deadline: '2026-10-22T05:59:00Z', hours: 2, stage: 'researching' },
      { id: 'a2', company: 'TD', role: 'Analyst', deadline: '2026-10-22T05:59:00Z', hours: 2, stage: 'applied' },
    ];
    expect(dueOn(input, '2026-10-21').map((d) => d.title)).toEqual(['FNCE 341 Midterm', 'RBC application']);
    expect(dueOn(input, '2026-10-22')).toEqual([]);
  });

  it('reminds on the day a student chose to apply by, before the deadline', () => {
    const input = testInput();
    input.courses[0].deliverables = [];
    const app = { id: 'a1', company: 'RBC', role: 'Analyst', deadline: '2026-11-21T06:59:00Z', hours: 2, stage: 'researching' as const, applyBy: '2026-10-21' };
    input.applications = [app, { ...app, id: 'a2', company: 'TD', stage: 'applied' }];
    const due = dueOn(input, '2026-10-21');
    expect(due.map((d) => [d.key, d.title])).toEqual([['b:a1', 'Apply to RBC']]);
    expect(dueOn(input, '2026-10-22')).toEqual([]);
    // On the deadline day itself the deadline is the reminder.
    input.applications = [{ ...app, applyBy: '2026-11-20' }];
    expect(dueOn(input, '2026-11-20').map((d) => d.key)).toEqual(['a:a1']);
  });
});

describe('missedCheckins', () => {
  const s = schedule(noon('2026-10-16'), noon('2026-10-19'), noon('2026-10-20'), noon('2026-10-21'));

  it('counts only past days with blocks, in a row, from the first day the student could check in', () => {
    const input = testInput();
    expect(missedCheckins(input, s, '2026-10-21', '2026-10-01').count).toBe(3); // the weekend had no blocks
    expect(missedCheckins(input, s, '2026-10-21', '2026-10-20').count).toBe(1);
    expect(missedCheckins(input, s, '2026-10-21', '2026-10-21').count).toBe(0); // brand-new plan
    expect(missedCheckins(input, null, '2026-10-21', '2026-10-01').count).toBe(0);
  });

  it('restarts after a check-in and identifies the run by it', () => {
    const input = { ...testInput(), checkins: [{ date: '2026-10-19', results: {} }] };
    expect(missedCheckins(input, s, '2026-10-21', '2026-10-21')).toEqual({ count: 1, runKey: '2026-10-19' });
  });

  it("doesn't count ticked-off days or reviewed weeks", () => {
    const done = schedule(noon('2026-10-19'), block('x#1', '2026-10-20T18:00:00Z', 1, { done: true }));
    expect(missedCheckins(testInput(), done, '2026-10-21', '2026-10-01').count).toBe(0);
    const reviewed = { ...testInput(), weeklyReviews: [{ weekStart: '2026-10-19', results: {}, actualHours: {} }] };
    expect(missedCheckins(reviewed, s, '2026-10-21', '2026-10-01').count).toBe(0);
  });
});

describe('carry-over line', () => {
  const checkin: CheckIn = { date: '2026-10-20', results: { 'a#1': 'done', 'b#1': 'not_done', 'c#1': 'partly' } };
  const result = (diff: Partial<RebalanceResult['diff']>, unplaced: ScheduleResult['unplaced'] = []): RebalanceResult => ({
    schedule: { blocks: [], unplaced, options: [] },
    diff: { moved: [], added: [], removed: [], protectedTouched: false, ...diff },
  });
  const line = (r: RebalanceResult, c = checkin) => carryLine(carrySummary(c, r, TZ), c.date, TZ);
  const thu = block('carry:b#1#1', '2026-10-22T15:00:00Z', 2, { taskId: 'carry:b#1' });
  const sat = block('carry:c#1#1', '2026-10-24T15:00:00Z', 0.5, { taskId: 'carry:c#1' });

  it('reads carry blocks added by the scheduler', () => {
    expect(line(result({ added: [thu] }))).toBe('2 h carried to Thu.');
    expect(line(result({ added: [thu, sat] }))).toBe('2.5 h carried over: 2 h to Thu, 30 min to Sat.');
    expect(line(result({ added: [block('carry:b#1#1', '2026-11-03T16:00:00Z', 1, { taskId: 'carry:b#1' })] }))).toBe('1 h carried to Tue, Nov 3.');
    expect(line(result({ added: [block('carry:b#1#1', '2026-10-21T03:00:00Z', 1, { taskId: 'carry:b#1' })] }))).toBe('1 h carried to later today.');
  });

  it('reads unfinished blocks that moved, ignoring other moves', () => {
    const at = (b: PlanBlock) => ({ start: b.start, end: b.end });
    const moved = [
      { blockId: 'b#1', title: 'b', from: at(sat), to: at(thu) },
      { blockId: 'other', title: 'o', from: at(sat), to: at(sat) },
    ];
    expect(line(result({ moved }))).toBe('2 h carried to Thu.');
  });

  it('says what could not be placed, and when there was nothing to carry', () => {
    expect(line(result({ added: [sat] }, [{ taskId: 'carry:b#1', title: 'b', hours: 2, reason: '' }]))).toBe(
      "30 min carried to Sat. 2 h couldn't be placed yet.",
    );
    expect(line(result({ removed: [block('b#1', '2026-10-20T18:00:00Z', 2)] }))).toBe("2 h couldn't be placed yet.");
    expect(line(result({}), { date: '2026-10-20', results: { 'a#1': 'done' } })).toBe('All checked off. Nothing to carry over.');
  });
});

describe('checkinNow', () => {
  it('plans from after a block already called off for today, so its hours are not planned twice', () => {
    const later = block('b#1', '2026-10-21T01:00:00Z', 2);
    const now = '2026-10-20T23:30:00Z';
    expect(checkinNow([later], { 'b#1': 'not_done' }, now)).toBe('2026-10-21T03:00:00Z');
    expect(checkinNow([later], { 'b#1': 'done' }, now)).toBe(now);
    expect(checkinNow([block('a#1', '2026-10-20T15:00:00Z')], { 'a#1': 'not_done' }, now)).toBe(now);
  });
});
