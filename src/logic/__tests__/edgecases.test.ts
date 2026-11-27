// PRD Appendix F: the awkward cases a real semester throws at the engine.
import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlannerInput } from '../../types/index.js';
import { buildSchedule, computeWeeklyLoad, rebalance, weeklyCapacity } from '../index.js';
import { busyTimes, overlaps } from '../busy.js';
import { instantMs, localDateOf, localMinuteOf } from '../time.js';
import { busyTerm, course, deliverable, shift, student, ZONE } from './fixtures.js';

const FROM = '2026-08-31T06:00:00Z';
const hoursOf = (blocks: PlanBlock[], taskId: string) =>
  blocks.filter((b) => b.taskId === taskId).reduce((a, b) => a + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);
const withItems = (...items: Parameters<typeof deliverable>[0][]): PlannerInput =>
  student({ courses: [course({ credits: 0, deliverables: items.map((d) => deliverable(d)) })] });

describe('Appendix F: deadlines', () => {
  it('plans a TBA exam to finish before the last day of term', () => {
    const { blocks, unplaced } = buildSchedule(withItems({ type: 'final', due: null, status: 'TBA', weightPct: 40 }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1') + unplaced.reduce((a, u) => a + u.hours, 0)).toBe(13.5); // 13.33 h, rounded up
    expect(blocks.every((b) => b.end <= '2026-12-18T07:00:00Z')).toBe(true);
    expect(blocks[0].title).toBe('FNCE 341 Midterm (TBA) prep');
  });

  it('plans only the student’s share of a group project', () => {
    const { blocks } = buildSchedule(withItems({ type: 'project', weightPct: 30, userSharePct: 25 }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1')).toBe(3); // 12 h × 25%
  });

  it('plans a rolling deadline with no date three weeks into term', () => {
    const { blocks } = buildSchedule(withItems({ due: null, softDeadline: true }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1')).toBe(8);
    expect(blocks.every((b) => b.end <= '2026-09-21T06:00:00Z')).toBe(true);
  });

  it('still plans a course whose weights do not add up to 100%', () => {
    const input = withItems({ id: 'a', weightPct: 30 }, { id: 'b', type: 'final', weightPct: 50, due: '2026-12-10T18:00:00Z' });
    const { blocks } = buildSchedule(input, { from: FROM });
    expect(hoursOf(blocks, 'prep:a')).toBe(8);
    expect(hoursOf(blocks, 'prep:b')).toBe(15);
    expect(computeWeeklyLoad(input)).toHaveLength(16);
  });
});

const clashes = (input: PlannerInput, blocks: PlanBlock[]) => {
  const busy = busyTimes(input, '2026-08-31', '2026-12-18');
  return blocks.filter((b) => busy.some((x) => overlaps(x, { startMs: instantMs(b.start), endMs: instantMs(b.end) })));
};

describe('Appendix F: work and time off', () => {
  const lab = { day: 'FRI', start: '13:00', end: '14:50', recurrence: 'biweekly' } as const;
  const input = student({
    courses: [course({ classMeetings: [lab], deliverables: [deliverable()] })],
    shiftPatterns: [
      { day: 'MON', start: '17:00', end: '21:00', jobLabel: 'Grocery', offCampus: true },
      { day: 'SAT', start: '08:00', end: '16:00', jobLabel: 'Warehouse', offCampus: true },
      { day: 'SUN', start: '12:00', end: '16:00', jobLabel: 'Library', offCampus: false, onCallPct: 50 },
    ],
  });
  const plan = buildSchedule(input, { from: FROM });

  it('never plans study over either job, an on-call shift or a lab', () => {
    expect(clashes(input, plan.blocks)).toEqual([]);
  });

  it('counts both jobs, half of the on-call shift and only odd-week labs', () => {
    const base = 168 - 56 - 6 - 5 - 21 - 7; // no class, protected 6
    expect(weeklyCapacity(input, '2026-09-14')).toBeCloseTo((base - 12 - 2 - 110 / 60) * 0.9, 6); // week 3
    expect(weeklyCapacity(input, '2026-09-21')).toBeCloseTo((base - 12 - 2) * 0.9, 6); // week 4, no lab
    expect(computeWeeklyLoad(input)[2].offCampusH).toBe(12);
  });

  it('frees class time in reading week and asks for less coursework', () => {
    const week = (start: string) => computeWeeklyLoad(input).find((w) => w.weekStart === start)!;
    expect(week('2026-11-09').capacityH).toBeGreaterThan(week('2026-10-26').capacityH); // week 9 has the lab
    expect(hoursOf(plan.blocks, 'upkeep:c1:2026-11-09')).toBe(0.5); // 30% of 1.65 h, rounded up
  });
});

describe('Appendix F: changes', () => {
  const NOW = '2026-10-19T06:00:00Z';
  const input = student({ courses: [course({ deliverables: [deliverable()] }), course({ id: 'c2', code: 'ACCT 323', deliverables: [deliverable({ id: 'x', courseId: 'c2' })] })] });
  const plan = buildSchedule(input, { from: NOW });

  it('moves prep for a deferred exam to fit the new date', () => {
    const deferred = deliverable({ due: '2026-11-25T18:00:00Z' });
    const { result } = rebalance(input, plan, { type: 'edit_deliverable', deliverable: deferred }, NOW);
    expect(hoursOf(result.schedule.blocks, 'prep:d1')).toBe(8);
    expect(result.schedule.blocks.filter((b) => b.taskId === 'prep:d1').every((b) => b.start >= '2026-11-11')).toBe(true);
  });

  it('drops the demand and future blocks of a dropped course, keeping the past', () => {
    const dropped = { ...input, courses: input.courses.filter((c) => c.id !== 'c2') };
    const past = plan.blocks.slice(0, 2);
    const after = buildSchedule(dropped, { from: '2026-10-20T06:00:00Z', locked: past });
    const kept = new Set(past.map((b) => b.id));
    const ofC2 = after.blocks.filter((b) => b.taskId.startsWith('upkeep:c2:') || b.taskId === 'prep:x');
    expect(ofC2.every((b) => kept.has(b.id))).toBe(true);
    const demand = (i: PlannerInput) => computeWeeklyLoad(i).reduce((a, w) => a + w.demandH, 0);
    expect(demand(dropped)).toBeLessThan(demand(input));
  });

  it('replans at once for a shift posted with less than a day’s notice', () => {
    const tomorrow = plan.blocks.find((b) => b.start < '2026-10-20T06:00:00Z')!;
    const late = shift(tomorrow.start, new Date(instantMs(tomorrow.start) + 4 * 3_600_000).toISOString(), { id: 'late' });
    const out = rebalance(input, plan, { type: 'add_shift', shift: late }, NOW);
    expect(out.result.diff.moved.map((m) => m.blockId)).toContain(tomorrow.id);
    expect(clashes(out.input, out.result.schedule.blocks)).toEqual([]);
  });
});

describe('Appendix F: clock changes', () => {
  // Weeks with a real clock change in every version of the time-zone data.
  it.each([
    ['spring forward', '2026-03-02', '2026-03-09T18:00:00Z'],
    ['fall back', '2025-10-27', '2025-11-03T18:00:00Z'],
  ])('%s: blocks keep wall-clock times and the right lengths', (_name, monday, due) => {
    const input = student({ semesterStart: monday, semesterEnd: '2026-12-18', breakWeeks: [], courses: [course({ deliverables: [deliverable({ due })] })] });
    const { blocks, unplaced } = buildSchedule(input, { from: `${monday}T07:00:00Z` });
    expect(unplaced).toEqual([]);
    expect(clashes(input, blocks)).toEqual([]);
    for (const b of blocks) {
      const [start, end] = [localMinuteOf(instantMs(b.start), ZONE), localMinuteOf(instantMs(b.end), ZONE)];
      expect(start % 30, b.start).toBe(0);
      expect(end - start).toBe((instantMs(b.end) - instantMs(b.start)) / 60_000); // no block spans the change
      expect(localDateOf(b.start, ZONE) === localDateOf(b.end, ZONE)).toBe(true);
    }
  });
});

describe('speed', () => {
  it('forecasts and plans a busy 16-week term in under 300 ms', () => {
    const input = busyTerm();
    const runs = [1, 2, 3].map(() => {
      const start = performance.now();
      computeWeeklyLoad(input);
      buildSchedule(input, { from: FROM });
      return performance.now() - start;
    });
    expect(Math.min(...runs)).toBeLessThan(300);
  });
});
