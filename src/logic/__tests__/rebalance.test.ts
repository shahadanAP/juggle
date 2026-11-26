import { describe, expect, it } from 'vitest';
import type { ChangeEvent, PlanBlock, PlannerInput, ScheduleResult } from '../../types';
import { rebalance } from '../rebalance';
import { buildScheduleSimple } from '../simple';
import { course, deliverable, student } from './fixtures';

const NOW = '2026-10-12T06:00:00Z'; // Mon Oct 12, 00:00

/** One 8 h midterm due Oct 28 and no weekly coursework. */
const input = student({ courses: [course({ credits: 0, deliverables: [deliverable()] })] });
const plan = buildScheduleSimple(input, { from: NOW });
const first = plan.blocks[0];

const eventOver = (b: PlanBlock): ChangeEvent => ({
  type: 'add_event',
  event: { id: 'clash', title: 'Interview', start: b.start, end: b.end },
});
const run = (change: ChangeEvent, current: ScheduleResult = plan, now = NOW, from: PlannerInput = input) =>
  rebalance(from, current, change, now);

describe('rebalance', () => {
  it('moves a block out of the way of a new event', () => {
    const { result } = run(eventOver(first));
    expect(result.diff.moved.map((m) => m.blockId)).toContain(first.id);
    expect(result.schedule.blocks.map((b) => b.start)).not.toContain(first.start);
    expect(result.schedule.blocks).toHaveLength(plan.blocks.length);
    expect(result.diff.protectedTouched).toBe(false);
  });

  it('returns the changed input and leaves everything passed in alone', () => {
    const before = structuredClone({ input, plan });
    const out = run(eventOver(first));
    expect(out.input.oneOffEvents.map((e) => e.id)).toEqual(['clash']);
    expect({ input, plan }).toEqual(before);
    expect(run(eventOver(first))).toEqual(out);
  });

  it('reports no differences when the change affects nothing', () => {
    const { result } = run({ type: 'remove_event', eventId: 'nothing' });
    expect(result.diff).toMatchObject({ moved: [], added: [], removed: [] });
  });
});
