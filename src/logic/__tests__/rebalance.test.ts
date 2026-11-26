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

describe('rebalance: blocks that must not move', () => {
  it('keeps done, pinned and started blocks even under a new event', () => {
    const [a, b, c] = plan.blocks;
    const current = { ...plan, blocks: [{ ...a, done: true }, { ...b, pinned: true }, c, ...plan.blocks.slice(3)] };
    const now = new Date(Date.parse(c.start) + 60_000).toISOString(); // c has just started
    for (const block of current.blocks.slice(0, 3)) {
      const { result } = run(eventOver(block), current, now);
      expect(result.schedule.blocks).toContainEqual(block);
    }
  });

  it('plans a missed hour again and shows it as added', () => {
    const { result } = run({ type: 'remove_event', eventId: 'nothing' }, plan, '2026-10-15T06:00:00Z');
    expect(result.diff.added).toHaveLength(2); // the two unanswered hours of Oct 14
    expect(result.diff.removed).toEqual([]);
  });

  it('removes the future study for finished work', () => {
    const done: ChangeEvent = { type: 'edit_deliverable', deliverable: deliverable({ status: 'done' }) };
    const { result } = run(done);
    expect(result.diff.removed).toHaveLength(plan.blocks.length);
    expect(result.schedule.blocks).toEqual([]);
  });
});

describe('rebalance: more than three weeks away', () => {
  const exam = deliverable({ due: '2026-11-18T18:00:00Z' }); // its window opens Nov 4
  const later = student({ courses: [course({ credits: 0, deliverables: [exam] })] });
  const far = buildScheduleSimple(later, { from: NOW });
  const change = (c: ChangeEvent) => run(c, far, NOW, later).result;

  it('leaves far-off blocks where they are', () => {
    const result = change({ type: 'remove_event', eventId: 'nothing' });
    expect(result.schedule.blocks).toEqual(far.blocks);
  });

  it('moves a far-off block that a new event covers, and only that one', () => {
    const result = change(eventOver(far.blocks[0]));
    expect(result.diff.moved.map((m) => m.blockId)).not.toContain(far.blocks[2].id);
    expect(result.schedule.blocks.map((b) => b.start)).not.toContain(far.blocks[0].start);
    expect(result.schedule.blocks).toHaveLength(far.blocks.length);
  });

  it('removes far-off blocks that would end after a new, earlier due date', () => {
    const earlier = { ...exam, due: '2026-10-28T18:00:00Z' };
    const { blocks } = change({ type: 'edit_deliverable', deliverable: earlier }).schedule;
    expect(blocks.every((b) => b.end <= earlier.due)).toBe(true);
    expect(blocks).toHaveLength(far.blocks.length);
  });
});

describe('rebalance: carried-over work', () => {
  const carried: PlanBlock = { ...first, id: 'carry:x#1', taskId: 'carry:x', title: 'Carried reading' };
  const slot = { start: '2026-10-13T15:00:00Z', end: '2026-10-13T16:00:00Z' };
  const current = { ...plan, blocks: [{ ...carried, ...slot }, ...plan.blocks] };

  it('keeps a carried block that still fits', () => {
    const { result } = run({ type: 'remove_event', eventId: 'nothing' }, current);
    expect(result.schedule.blocks).toContainEqual({ ...carried, ...slot });
    expect(result.diff.removed).toEqual([]);
  });

  it('reports carried hours that no longer fit, adding to any already unplaced', () => {
    const waiting = { taskId: 'carry:x', title: 'Carried reading', hours: 2, reason: 'No room' };
    const { result } = run(eventOver({ ...carried, ...slot }), { ...current, unplaced: [waiting] });
    expect(result.schedule.unplaced).toEqual([{ ...waiting, hours: 3 }]);
  });
});
