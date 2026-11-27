import { describe, expect, it } from 'vitest';
import type { Deliverable, PlanBlock, PlannerInput } from '../../types/index.js';
import { busyTimes, overlaps } from '../busy.js';
import { buildSchedule } from '../full.js';
import { instantMs, localDateOf } from '../time.js';
import { course, deliverable, student, ZONE } from './fixtures.js';

const FROM = '2026-10-12T06:00:00Z'; // Mon Oct 12, 00:00
const minutes = (b: PlanBlock) => (instantMs(b.end) - instantMs(b.start)) / 60_000;
const dayOf = (b: PlanBlock) => localDateOf(b.start, ZONE);

/** Coursework-free students: only the deliverables given. */
const only = (items: Deliverable[], over: Partial<PlannerInput> = {}) =>
  student({ courses: [course({ credits: 0, deliverables: items })], ...over });

describe('buildSchedule: blocks', () => {
  const { blocks, unplaced } = buildSchedule(only([deliverable()]), { from: FROM });

  it('splits midterm prep into 90-minute blocks and a shorter last one', () => {
    expect(blocks.map(minutes).sort((a, b) => b - a)).toEqual([90, 90, 90, 90, 90, 30]);
    expect(blocks.map((b) => b.id).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `prep:d1#${n}`));
    expect(unplaced).toEqual([]);
  });

  it('uses 60-minute blocks for other work and half hours on the grid', () => {
    const quiz = deliverable({ type: 'quiz', weightPct: 25 }); // 1.67 h → 2 h
    const plan = buildSchedule(only([quiz]), { from: FROM });
    expect(plan.blocks.map(minutes)).toEqual([60, 60]);
    for (const b of plan.blocks) expect(instantMs(b.start) % (30 * 60_000)).toBe(0);
  });

  it('never overlaps busy time, stays in study hours and ends by the deadline', () => {
    const busy = busyTimes(only([deliverable()]), '2026-10-12', '2026-10-28');
    for (const b of blocks) {
      const span = { startMs: instantMs(b.start), endMs: instantMs(b.end) };
      expect(busy.some((x) => overlaps(span, x)), b.start).toBe(false);
      expect(b.end <= '2026-10-28T18:00:00Z').toBe(true);
    }
  });

  it('takes a break after two blocks in a row', () => {
    const many = [1, 2, 3, 4].map((n) => deliverable({ id: `d${n}`, type: 'assignment', weightPct: 30 }));
    const plan = buildSchedule(only(many), { from: FROM });
    const sorted = [...plan.blocks].sort((a, b) => a.start.localeCompare(b.start));
    let run = 1;
    for (let i = 1; i < sorted.length; i++) {
      run = instantMs(sorted[i].start) - instantMs(sorted[i - 1].end) < 15 * 60_000 ? run + 1 : 1;
      expect(run, sorted[i].start).toBeLessThanOrEqual(2);
    }
  });

  it('keeps each day under the daily cap', () => {
    const input = only([deliverable(), deliverable({ id: 'd2' })]);
    input.profile.maxFlexHoursPerDay = 2;
    const perDay = new Map<string, number>();
    for (const b of buildSchedule(input, { from: FROM }).blocks) perDay.set(dayOf(b), (perDay.get(dayOf(b)) ?? 0) + minutes(b));
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(120);
  });
});

describe('buildSchedule: two deadlines on one day', () => {
  const morning = deliverable({ id: 'a', type: 'assignment', due: '2026-10-28T15:00:00Z' }); // 9 am
  const evening = deliverable({ id: 'b', type: 'assignment', due: '2026-10-29T03:00:00Z' }); // 9 pm
  const onDay = (blocks: PlanBlock[], id: string) => blocks.filter((b) => b.taskId === id && dayOf(b) === '2026-10-28');

  it('finishes all but the last item before the due day', () => {
    const { blocks } = buildSchedule(only([morning, evening]), { from: '2026-10-27T18:00:00Z' });
    expect(onDay(blocks, 'prep:a')).toEqual([]);
    expect(onDay(blocks, 'prep:b').length).toBeGreaterThan(0);
  });

  it('still uses the due day rather than leave hours unplaced', () => {
    const late = buildSchedule(only([morning, evening]), { from: '2026-10-28T06:00:00Z' });
    expect(late.blocks.filter((b) => b.taskId === 'prep:a').length).toBeGreaterThan(0);
  });
});

describe('buildSchedule: locked blocks and missed hours', () => {
  const NOW = '2026-10-20T18:00:00Z';
  const base = buildSchedule(only([deliverable()]), { from: FROM });
  const past = base.blocks.filter((b) => b.end <= NOW);
  const total = (blocks: PlanBlock[]) => blocks.filter((b) => b.taskId === 'prep:d1').reduce((a, b) => a + minutes(b), 0);

  it('keeps locked blocks exactly and plans past unanswered time again', () => {
    const plan = buildSchedule(only([deliverable()]), { from: NOW, locked: past });
    for (const b of past) expect(plan.blocks).toContainEqual(b);
    expect(total(plan.blocks)).toBe(480 + total(past));
  });

  it('counts past blocks the student marked done', () => {
    const done = past.map((b) => ({ ...b, done: true }));
    expect(total(buildSchedule(only([deliverable()]), { from: NOW, locked: done }).blocks)).toBe(480);
  });
});

describe('buildSchedule: not enough time', () => {
  const away = { id: 'trip', title: 'Away', start: '2026-10-14T06:00:00Z', end: '2026-10-28T18:00:00Z' };

  it('pulls work forward up to two lead windows', () => {
    const plan = buildSchedule(only([deliverable()], { oneOffEvents: [away] }), { from: '2026-09-28T06:00:00Z' });
    expect(plan.unplaced).toEqual([]);
    expect(plan.blocks.every((b) => b.start >= '2026-09-30T06:00:00Z')).toBe(true);
  });

  it('reports what does not fit, in half hours, with a reason', () => {
    const plan = buildSchedule(only([deliverable()], { oneOffEvents: [away] }), { from: '2026-10-13T20:00:00Z' });
    const placed = plan.blocks.reduce((a, b) => a + minutes(b), 0) / 60;
    expect(plan.unplaced).toHaveLength(1);
    expect(plan.unplaced[0]).toMatchObject({ taskId: 'prep:d1', reason: 'No free study time before Oct 28, 12:00 PM' });
    expect(placed + plan.unplaced[0].hours).toBe(8);
  });

  it('gives the same result every time and leaves the input alone', () => {
    const input = student({ courses: [course({ deliverables: [deliverable()] })] });
    const copy = structuredClone(input);
    expect(buildSchedule(input, { from: FROM })).toEqual(buildSchedule(copy, { from: FROM }));
    expect(input).toEqual(copy);
  });
});
