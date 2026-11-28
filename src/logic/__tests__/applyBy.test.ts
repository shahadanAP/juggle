import { describe, expect, it } from 'vitest';
import type { ApplicationTask } from '../../types/index.js';
import { buildWorkItems } from '../demand.js';
import { buildSchedule } from '../full.js';
import { buildScheduleSimple } from '../simple.js';
import { instantMs, localDateOf } from '../time.js';
import { course, student, ZONE } from './fixtures.js';

const FROM = '2026-10-12T06:00:00Z'; // Mon Oct 12, 00:00 in Calgary

/** A student with no coursework and one unsent application, due Nov 20. */
function withApp(over: Partial<ApplicationTask> = {}) {
  const app: ApplicationTask = {
    id: 'atb',
    company: 'ATB Financial',
    role: 'Summer analyst',
    deadline: '2026-11-21T05:00:00Z', // Nov 20, 10 or 11 pm (Alberta is UTC-6 from Nov 2026 in newer time-zone data)
    hours: 3,
    stage: 'researching',
    submittedAt: null,
    ...over,
  };
  return student({ courses: [course({ credits: 0, deliverables: [] })], applications: [app] });
}

const appBlocks = (blocks: { taskId: string; start: string; end: string }[]) => blocks.filter((b) => b.taskId === 'app:atb');
const lastDay = (blocks: { end: string }[]) => localDateOf(blocks.map((b) => b.end).sort().at(-1) as string, ZONE);
const hours = (blocks: { start: string; end: string }[]) =>
  blocks.reduce((sum, b) => sum + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);

describe('apply-by day', () => {
  it('without one, the work sits in the week before the deadline', () => {
    const blocks = appBlocks(buildSchedule(withApp(), { from: FROM }).blocks);
    expect(hours(blocks)).toBeCloseTo(3);
    expect(lastDay(blocks) >= '2026-11-13').toBe(true);
  });

  it('with one, the work is done by the end of that day, and the deadline stays the limit', () => {
    const input = withApp({ applyBy: '2026-10-14' });
    const item = buildWorkItems(input).find((i) => i.taskId === 'app:atb')!;
    expect(item.dueDate).toBe('2026-11-20');
    expect(item.targetDate).toBe('2026-10-15');
    expect(item.days.map((d) => d.date)).toEqual(['2026-10-12', '2026-10-13', '2026-10-14']);

    for (const plan of [buildSchedule(input, { from: FROM }), buildScheduleSimple(input, { from: FROM })]) {
      const blocks = appBlocks(plan.blocks);
      expect(hours(blocks)).toBeCloseTo(3);
      expect(lastDay(blocks) <= '2026-10-14').toBe(true);
      expect(plan.unplaced).toEqual([]);
    }
  });

  it('a passed apply-by day still leaves the work planned before the deadline', () => {
    const plan = buildSchedule(withApp({ applyBy: '2026-10-05' }), { from: FROM });
    const blocks = appBlocks(plan.blocks);
    expect(hours(blocks)).toBeCloseTo(3);
    expect(blocks.every((b) => instantMs(b.start) >= instantMs(FROM) && b.end <= '2026-11-21T05:00:00Z')).toBe(true);
    expect(plan.unplaced).toEqual([]);
  });

  it('an apply-by day on or after the deadline changes nothing', () => {
    const plain = buildWorkItems(withApp()).find((i) => i.taskId === 'app:atb');
    const late = buildWorkItems(withApp({ applyBy: '2026-11-20' })).find((i) => i.taskId === 'app:atb');
    expect(late).toEqual(plain);
  });
});
