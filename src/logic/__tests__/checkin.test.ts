import { describe, expect, it } from 'vitest';
import type { CheckIn, PlanBlock, ScheduleResult } from '../../types/index.js';
import { buildSchedule, rebalance } from '../index.js';
import { instantMs, localDateOf } from '../time.js';
import { course, deliverable, student, ZONE } from './fixtures.js';

const input = student({ courses: [course({ credits: 0, deliverables: [deliverable()] })] }); // 8 h midterm, Oct 28
const plan = buildSchedule(input, { from: '2026-10-12T06:00:00Z' });
const [first, second] = plan.blocks; // both on Wed Oct 14
const NIGHT = '2026-10-15T04:00:00Z'; // Oct 14, 10 pm
const hours = (blocks: PlanBlock[], taskId: string) =>
  blocks.filter((b) => b.taskId === taskId).reduce((a, b) => a + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);
const checkIn = (results: CheckIn['results'], current: ScheduleResult = plan, now = NIGHT) =>
  rebalance(input, current, { type: 'checkin', checkin: { date: '2026-10-14', results } }, now);

describe('check-in carry-over', () => {
  it('carries a block that was not done, in full, before the same deadline', () => {
    const { input: saved, result } = checkIn({ [first.id]: 'not_done', [second.id]: 'done' });
    const carried = result.diff.added.filter((b) => b.taskId === `carry:${first.id}`);
    expect(hours(carried, `carry:${first.id}`)).toBe(1.5);
    expect(carried.every((b) => b.end <= '2026-10-28T18:00:00Z' && b.start >= NIGHT)).toBe(true);
    expect(carried[0].title).toBe('FNCE 341 Midterm prep (carried over)');
    expect(saved.checkins).toHaveLength(1);
  });

  it('marks finished blocks done and carries nothing for them', () => {
    const { result } = checkIn({ [first.id]: 'done', [second.id]: 'done' });
    expect(result.schedule.blocks.filter((b) => b.done).map((b) => b.id)).toEqual([first.id, second.id]);
    expect(result.schedule.blocks.some((b) => b.taskId.startsWith('carry:'))).toBe(false);
  });

  it('carries half of a partly done block, rounded up to a half hour', () => {
    const { result } = checkIn({ [first.id]: 'partly', [second.id]: 'done' });
    expect(hours(result.schedule.blocks, `carry:${first.id}`)).toBe(1); // half of 1.5 h, rounded up
  });

  it('does not plan the original hours again on top of the carry-over', () => {
    const { result } = checkIn({ [first.id]: 'not_done', [second.id]: 'done' });
    expect(hours(result.schedule.blocks, 'prep:d1')).toBe(8);
    expect(localDateOf(first.start, ZONE)).toBe('2026-10-14');
  });
});

describe('carried hours are never dropped', () => {
  it('reports carried hours that cannot fit as unplaced', () => {
    const away = { id: 'trip', title: 'Away', start: NIGHT, end: '2026-10-28T18:00:00Z' };
    const busy = { ...input, oneOffEvents: [away] };
    const out = rebalance(busy, plan, { type: 'checkin', checkin: { date: '2026-10-14', results: { [first.id]: 'not_done' } } }, NIGHT);
    expect(out.result.schedule.unplaced).toContainEqual(
      expect.objectContaining({ taskId: `carry:${first.id}`, hours: 1.5 }),
    );
  });

  it('keeps the same carry-over through later changes, without doubling it', () => {
    const { input: saved, result } = checkIn({ [first.id]: 'not_done', [second.id]: 'done' });
    const later = rebalance(saved, result.schedule, { type: 'remove_event', eventId: 'none' }, '2026-10-15T15:00:00Z');
    expect(hours(later.result.schedule.blocks, `carry:${first.id}`)).toBe(1.5);
    expect(hours(later.result.schedule.blocks, 'prep:d1')).toBe(8);
  });

  it('carries a carried block again if it is missed too', () => {
    const { input: saved, result } = checkIn({ [first.id]: 'not_done', [second.id]: 'done' });
    const carried = result.schedule.blocks.find((b) => b.taskId === `carry:${first.id}`)!;
    const day = localDateOf(carried.start, ZONE);
    const after = new Date(instantMs(carried.end) + 3_600_000).toISOString();
    const again = rebalance(saved, result.schedule, { type: 'checkin', checkin: { date: day, results: { [carried.id]: 'not_done' } } }, after);
    expect(hours(again.result.schedule.blocks, `carry:${carried.id}`)).toBe(1.5);
    expect(again.result.schedule.blocks.find((b) => b.id === `carry:${carried.id}#1`)?.title).toBe('FNCE 341 Midterm prep (carried over)');
  });
});
