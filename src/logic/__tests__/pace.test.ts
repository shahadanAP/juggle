import { describe, expect, it } from 'vitest';
import type { ScheduleResult, WeeklyReview } from '../../types/index.js';
import { buildSchedule, updatePace } from '../index.js';
import { paceKeyOf } from '../pace.js';
import { course, deliverable, student } from './fixtures.js';

const WEEK = '2026-09-14';
const FROM = '2026-09-14T06:00:00Z';
const base = student({ courses: [course({ deliverables: [deliverable()] })] });

/** A review of every upkeep block that week: all done, taking `factor` times as long as planned. */
function review(schedule: ScheduleResult, factor: number): WeeklyReview {
  const blocks = schedule.blocks.filter((b) => b.taskId === `upkeep:c1:${WEEK}`);
  const planned = blocks.reduce((a, b) => a + (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000, 0);
  return {
    weekStart: WEEK,
    results: Object.fromEntries(blocks.map((b) => [b.id, 'done'])),
    actualHours: { [`upkeep:c1:${WEEK}`]: planned * factor },
  };
}

describe('updatePace', () => {
  const plan = buildSchedule(base, { from: FROM });

  it('leaves pace alone when the work took as long as planned, and saves the review', () => {
    const r = review(plan, 1);
    const next = updatePace(base, r, plan);
    expect(next.pace).toEqual({ upkeep: 1 });
    expect(next.weeklyReviews).toEqual([r]);
    expect(base.weeklyReviews).toEqual([]);
  });

  it('moves the estimate 30% of the way: 1.5 × planned gives 1.15', () => {
    expect(updatePace(base, review(plan, 1.5), plan).pace.upkeep).toBeCloseTo(1.15, 6);
    expect(updatePace(base, review(plan, 0.5), plan).pace.upkeep).toBeCloseTo(0.85, 6);
  });

  it('keeps pace between 0.6 and 1.8', () => {
    expect(updatePace({ ...base, pace: { upkeep: 1.7 } }, review(plan, 5), plan).pace.upkeep).toBe(1.8);
    expect(updatePace({ ...base, pace: { upkeep: 0.65 } }, review(plan, 0), plan).pace.upkeep).toBe(0.6);
  });
});

describe('learned pace over several weeks', () => {
  it('after 3 reviews at 1.5 × planned, estimates move toward what it really took', () => {
    let input = base;
    let plan = buildSchedule(input, { from: FROM });
    const estimates: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = review(plan, 1.5);
      input = updatePace(input, r, plan);
      plan = buildSchedule(input, { from: FROM });
      estimates.push(1.65 * (input.pace.upkeep ?? 1));
      expect(estimates[i]).toBeLessThanOrEqual(r.actualHours[`upkeep:c1:${WEEK}`]); // never overshoots
    }
    expect(estimates[0]).toBeLessThan(estimates[1]);
    expect(estimates[1]).toBeLessThan(estimates[2]);
    expect(input.pace.upkeep).toBeLessThanOrEqual(1.8);
  });

  it('ignores skipped or unanswered blocks and work with no pace', () => {
    const r = { ...review(plan(), 2), results: {} };
    expect(updatePace(base, r, plan()).pace).toEqual({});
  });

  it('knows the kind of each task, including carried-over work', () => {
    expect(paceKeyOf(base, 'prep:d1')).toBe('midterm');
    expect(paceKeyOf(base, 'carry:prep:d1#3')).toBe('midterm');
    expect(paceKeyOf(base, 'carry:carry:upkeep:c1:2026-09-14#1#2')).toBe('upkeep');
    expect(paceKeyOf(base, 'app:x')).toBe('application');
    expect(paceKeyOf(base, 'buffer:2026-09-14')).toBeNull();
  });
});

const plan = () => buildSchedule(base, { from: FROM });
