import { describe, expect, it } from 'vitest';
import type { Deliverable, PlanBlock, PlannerInput } from '../../types/index.js';
import { busyTimes, overlaps } from '../busy.js';
import { buildScheduleSimple } from '../index.js';
import { instantMs, localDateOf } from '../time.js';
import { course, deliverable, student, ZONE } from './fixtures.js';

const FROM = '2026-10-12T06:00:00Z'; // Mon Oct 12, 00:00

/** One 8 h midterm due Wed Oct 28 at noon, and no weekly coursework. */
const oneExam = (over: Partial<PlannerInput> = {}, items: Deliverable[] = [deliverable()]) =>
  student({ courses: [course({ credits: 0, deliverables: items })], ...over });

const hoursBy = (blocks: PlanBlock[], key: (b: PlanBlock) => string) => {
  const out = new Map<string, number>();
  for (const b of blocks) out.set(key(b), (out.get(key(b)) ?? 0) + 1);
  return out;
};
const dayOf = (b: PlanBlock) => localDateOf(b.start, ZONE);

describe('buildScheduleSimple: placement', () => {
  const { blocks, unplaced, options } = buildScheduleSimple(oneExam(), { from: FROM });

  it('splits the work into whole one-hour blocks with stable ids', () => {
    expect(blocks.map((b) => b.id)).toEqual(Array.from({ length: 8 }, (_, i) => `prep:d1#${i + 1}`));
    for (const b of blocks) expect(instantMs(b.end) - instantMs(b.start)).toBe(3_600_000);
    expect(blocks[0]).toMatchObject({ taskId: 'prep:d1', kind: 'study', pinned: false, done: false });
    expect([unplaced, options]).toEqual([[], []]);
  });

  it('takes the earliest free hours inside the window, two a day for one task', () => {
    expect(blocks[0].start).toBe('2026-10-14T14:00:00Z'); // Wed 8 am, the first preferred hour
    expect([...hoursBy(blocks, dayOf).values()]).toEqual([2, 2, 2, 2]);
  });

  it('never overlaps busy time and ends before the deadline', () => {
    const busy = busyTimes(oneExam(), '2026-10-12', '2026-10-28');
    for (const b of blocks) {
      const span = { startMs: instantMs(b.start), endMs: instantMs(b.end) };
      expect(busy.some((x) => overlaps(span, x)), b.start).toBe(false);
      expect(span.endMs).toBeLessThanOrEqual(instantMs('2026-10-28T18:00:00Z'));
    }
  });

  it('rounds part hours up', () => {
    const quiz = deliverable({ type: 'quiz', weightPct: 20 }); // 1.33 h
    expect(buildScheduleSimple(oneExam({}, [quiz]), { from: FROM }).blocks).toHaveLength(2);
  });

  it('keeps each day under the daily cap', () => {
    const input = oneExam({}, [deliverable(), deliverable({ id: 'd2' }), deliverable({ id: 'd3' })]);
    input.profile.maxFlexHoursPerDay = 3;
    const plan = buildScheduleSimple(input, { from: FROM });
    expect(Math.max(...hoursBy(plan.blocks, dayOf).values())).toBe(3);
  });

  it('gives the earlier deadline the earlier hours', () => {
    const sooner = deliverable({ id: 'd2', due: '2026-10-22T18:00:00Z' });
    const plan = buildScheduleSimple(oneExam({}, [deliverable(), sooner]), { from: FROM });
    expect(plan.blocks[0].taskId).toBe('prep:d2');
  });

  it('places nothing before the from time', () => {
    const late = buildScheduleSimple(oneExam(), { from: '2026-10-20T18:00:00Z' });
    expect(late.blocks.every((b) => b.start >= '2026-10-20T18:00:00Z')).toBe(true);
  });

  it('plans nothing for a deadline that has passed', () => {
    const after = buildScheduleSimple(oneExam(), { from: '2026-10-29T06:00:00Z' });
    expect(after).toEqual({ blocks: [], unplaced: [], options: [] });
  });

  it('reports hours that do not fit, with a plain reason', () => {
    const plan = buildScheduleSimple(oneExam(), { from: '2026-10-27T20:00:00Z' }); // the afternoon before
    expect(plan.blocks).toHaveLength(4); // two that afternoon, two the next morning
    expect(plan.unplaced).toEqual([
      { taskId: 'prep:d1', title: 'FNCE 341 Midterm prep', hours: 4, reason: 'No free study time before Oct 28, 12:00 PM' },
    ]);
  });

  it('gives the same result every time and leaves the input alone', () => {
    const input = student({ courses: [course({ deliverables: [deliverable()] })] });
    const original = structuredClone(input);
    expect(buildScheduleSimple(input, { from: FROM })).toEqual(buildScheduleSimple(structuredClone(input), { from: FROM }));
    expect(input).toEqual(original);
  });
});

describe('buildScheduleSimple: locked blocks', () => {
  const NOW = '2026-10-20T18:00:00Z'; // Tue Oct 20, noon
  const locked = (n: number, start: string, over: Partial<PlanBlock> = {}): PlanBlock => ({
    id: `prep:d1#${n}`,
    taskId: 'prep:d1',
    title: 'FNCE 341 Midterm prep',
    kind: 'study',
    start,
    end: new Date(Date.parse(start) + 3_600_000).toISOString().replace('.000', ''),
    pinned: false,
    done: false,
    ...over,
  });
  const yesterday = locked(1, '2026-10-19T15:00:00Z');
  const pinned = locked(2, '2026-10-21T15:00:00Z', { pinned: true });
  const plan = (blocks: PlanBlock[], input = oneExam()) => buildScheduleSimple(input, { from: NOW, locked: blocks });
  const added = (blocks: PlanBlock[], input = oneExam()) => plan(blocks, input).blocks.length - blocks.length;

  it('returns locked blocks unchanged and never plans over them', () => {
    const result = plan([yesterday, pinned]);
    expect(result.blocks).toContainEqual(yesterday);
    expect(result.blocks).toContainEqual(pinned);
    expect(result.blocks.filter((b) => b.start === pinned.start)).toHaveLength(1);
    expect(new Set(result.blocks.map((b) => b.id)).size).toBe(result.blocks.length);
  });

  it('counts a block that is still ahead', () => {
    expect(added([pinned])).toBe(7);
  });

  it('plans a past hour again when the student never said it was done', () => {
    expect(added([yesterday])).toBe(8);
  });

  it('counts a past hour marked done or confirmed in a check-in', () => {
    expect(added([locked(1, yesterday.start, { done: true })])).toBe(7);
    const checkins = [{ date: '2026-10-19', results: { 'prep:d1#1': 'done' as const } }];
    expect(added([yesterday], oneExam({ checkins }))).toBe(7);
  });

  it('plans the remaining half of partly done hours, rounded up to whole hours', () => {
    const two = [yesterday, locked(2, '2026-10-19T16:00:00Z')];
    const checkins = [{ date: '2026-10-19', results: { 'prep:d1#1': 'partly' as const, 'prep:d1#2': 'partly' as const } }];
    expect(added(two, oneExam({ checkins }))).toBe(7);
    expect(added([yesterday], oneExam({ checkins }))).toBe(8); // 7.5 h left
  });

  it('counts locked hours towards the daily cap', () => {
    const input = oneExam();
    input.profile.maxFlexHoursPerDay = 1;
    const result = plan([pinned], input);
    expect(result.blocks.filter((b) => dayOf(b) === '2026-10-21')).toEqual([pinned]);
  });
});

describe('buildScheduleSimple: full windows', () => {
  /** An event covering the whole 14-day window before the midterm. */
  const away = { id: 'trip', title: 'Away', start: '2026-10-14T06:00:00Z', end: '2026-10-28T18:00:00Z' };

  it('starts one lead window earlier when the window is full', () => {
    const { blocks, unplaced } = buildScheduleSimple(oneExam({ oneOffEvents: [away] }), { from: '2026-09-28T06:00:00Z' });
    expect(blocks).toHaveLength(8);
    expect(blocks.every((b) => b.start >= '2026-09-30T06:00:00Z' && b.end <= away.start)).toBe(true);
    expect(unplaced).toEqual([]);
  });

  it('does not reach back before the from time', () => {
    const { blocks, unplaced } = buildScheduleSimple(oneExam({ oneOffEvents: [away] }), { from: FROM });
    expect(blocks).toHaveLength(4); // Mon Oct 12 and Tue Oct 13
    expect(unplaced[0].hours).toBe(4);
  });

  it('accounts for every hour of a busy student, placed or unplaced', () => {
    const input = student({
      courses: [course({ deliverables: [deliverable()] })],
      profile: { ...student().profile, maxFlexHoursPerDay: 1 },
    });
    const { blocks, unplaced } = buildScheduleSimple(input, { from: '2026-08-31T06:00:00Z' });
    const total = (taskId: string) =>
      blocks.filter((b) => b.taskId === taskId).length +
      unplaced.filter((u) => u.taskId === taskId).reduce((a, u) => a + u.hours, 0);
    expect(total('prep:d1')).toBe(8);
    expect(total('upkeep:c1:2026-10-19')).toBe(2);
    expect(total('upkeep:c1:2026-11-09')).toBe(1); // reading week
  });
});
