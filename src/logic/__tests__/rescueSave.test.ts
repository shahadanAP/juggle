import priya from '../../../seed/priya.json';
import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlannerInput, ScheduleResult } from '../../types/index.js';
import { itemsBetween, resolveClashes, type Activity } from '../commitments.js';
import { buildSchedule } from '../full.js';
import { REAL_DAY } from '../methods.js';
import { DUE_BUFFER_MIN, NO_CHOICES, applyRescue, rescue, rescueTasks } from '../rescue.js';
import { instantMs } from '../time.js';

const input = structuredClone(priya) as unknown as PlannerInput;
const now = '2026-10-26T15:00:00Z'; // Monday 9 am in Calgary
const tasks = rescueTasks(input, now, 7);
const schedule = buildSchedule(input, { from: now, method: REAL_DAY });
const hours = (blocks: { start: string; end: string }[]) => blocks.reduce((sum, b) => sum + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);
const work = (id: string, start: string, end: string): Activity => ({ id, title: 'Work', category: 'work', start, end, level: 'must', travelMin: 0 });
const overlap = (a: { start: string; end: string }, b: { start: string; end: string }) => instantMs(a.start) < instantMs(b.end) && instantMs(b.start) < instantMs(a.end);

describe('saving a rescue plan', () => {
  it('never plans less study in all than the calendar had', () => {
    const plan = rescue(input, schedule, tasks, [], now);
    const saved = applyRescue(input, schedule, plan, [], now, {}, REAL_DAY);
    // Against the calendar's study that ends in time: the rescue plan leaves the last half hour free.
    const inTime = (s: ScheduleResult, t: (typeof tasks)[number]) => hours(s.blocks.filter((b) => b.taskId === t.id && !b.done && instantMs(b.end) > instantMs(now) && instantMs(b.end) <= instantMs(t.due) - DUE_BUFFER_MIN * 60_000));
    // Work may be shared out differently (most marks per hour first), but none is lost in all.
    const total = (s: ScheduleResult) => tasks.reduce((sum, t) => sum + Math.min(t.needH, inTime(s, t)), 0);
    expect(total(saved.schedule)).toBeGreaterThanOrEqual(total(schedule) - 0.01);
    // What is still short is said, never dropped quietly.
    const unplaced = saved.schedule.unplaced.filter((u) => tasks.some((t) => t.id === u.taskId)).reduce((sum, u) => sum + u.hours, 0);
    expect(unplaced).toBeCloseTo(saved.shortH, 2);
  });

  it('moves a block the student pinned when new work now takes its time', () => {
    const lastDue = Math.max(...tasks.map((t) => instantMs(t.due)));
    const other = schedule.blocks.find((b) => !tasks.some((t) => t.id === b.taskId) && !b.done && instantMs(b.start) > instantMs(now) + 3_600_000 && instantMs(b.end) < lastDue - 3_600_000);
    expect(other).toBeDefined();
    const pinned: ScheduleResult = { ...schedule, blocks: schedule.blocks.map((b): PlanBlock => (b.id === other!.id ? { ...b, pinned: true } : b)) };
    const shift = work('cover', new Date(instantMs(other!.start) - 3_600_000).toISOString(), new Date(instantMs(other!.end) + 3_600_000).toISOString());
    const first = rescue(input, pinned, tasks, [shift], now);
    const plan = rescue(input, pinned, tasks, [shift], now, { ...NO_CHOICES, clashes: Object.fromEntries(first.clashes.map((c) => [c.id, 'accept' as const])) });
    expect(plan.bumped).toContain(other!.id);
    const saved = applyRescue(input, pinned, plan, [shift], now, {}, REAL_DAY);
    for (const b of saved.schedule.blocks.filter((x) => x.taskId === other!.taskId)) expect(overlap(b, shift)).toBe(false);
  });
});

describe('two pieces of work at once', () => {
  // Priya's usual Friday shift is 5 to 9 pm.
  const from = instantMs(now);
  const until = instantMs('2026-11-01T06:00:00Z');
  const friday = itemsBetween(input, from, until).find((i) => i.kind === 'work' && i.start === '2026-10-30T23:00:00Z')!;

  it('clash: the new must-do keeps its time and the shift is cut around it', () => {
    const extra = work('noon', '2026-10-30T18:00:00Z', '2026-10-31T00:00:00Z'); // Fri noon to 6 pm
    const { items, clashes } = resolveClashes(itemsBetween(input, from, until, [extra]));
    const clash = clashes.find((c) => c.give.id === friday.id);
    expect(clash?.keep.id).toBe('added:noon');
    expect(clash?.action).toBe('start_late');
    expect(clash?.left).toEqual([{ start: '2026-10-31T00:00:00Z', end: '2026-10-31T03:00:00Z' }]);
    // Once agreed, nothing is left at the same time.
    const settled = resolveClashes(itemsBetween(input, from, until, [extra]), { [clash!.id]: 'accept' }).items;
    const pieces = settled.filter((i) => i.kind === 'work').flatMap((i) => i.held);
    for (const [n, a] of pieces.entries()) for (const b of pieces.slice(n + 1)) expect(overlap(a, b)).toBe(false);
    expect(items.length).toBe(settled.length);
  });

  it('the same shift said again is kept once, without asking', () => {
    const again = work('again', friday.start, friday.end);
    const { items, clashes } = resolveClashes(itemsBetween(input, from, until, [again]));
    expect(clashes.filter((c) => c.give.id === friday.id || c.keep.id === friday.id)).toEqual([]);
    expect(items.filter((i) => i.kind === 'work' && i.start === friday.start && i.held.length > 0)).toHaveLength(1);
  });

  it('back-to-back work is not a clash', () => {
    const before = work('before', '2026-10-30T18:00:00Z', friday.start);
    expect(resolveClashes(itemsBetween(input, from, until, [before])).clashes.filter((c) => c.give.kind === 'work' && c.keep.kind === 'work')).toEqual([]);
  });
});

describe('no last-minute study', () => {
  it(`ends every session at least ${DUE_BUFFER_MIN} minutes before its deadline, saved or not`, () => {
    const plan = rescue(input, schedule, tasks, [], now);
    const due = new Map(tasks.map((t) => [t.id, instantMs(t.due)]));
    for (const s of plan.plan.sessions) expect(instantMs(s.end)).toBeLessThanOrEqual(due.get(s.taskId)! - DUE_BUFFER_MIN * 60_000);
    const saved = applyRescue(input, schedule, plan, [], now, {}, REAL_DAY);
    for (const b of saved.schedule.blocks.filter((x) => due.has(x.taskId) && !x.done && instantMs(x.end) > instantMs(now) && !x.pinned)) {
      expect(instantMs(b.end)).toBeLessThanOrEqual(due.get(b.taskId)! - DUE_BUFFER_MIN * 60_000);
    }
  });

  it('refuses a session the student picks inside that half hour', () => {
    const t = tasks[0];
    const start = new Date(instantMs(t.due) - 60 * 60_000).toISOString();
    const end = new Date(instantMs(t.due) - 10 * 60_000).toISOString();
    expect(rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, study: [{ taskId: t.id, start, end }] }).study[0].problem).toMatch(/30 minutes/);
  });
});

describe('free time left', () => {
  it('is only time nothing is planned in, from now on', () => {
    const plan = rescue(input, schedule, tasks, [], now);
    expect(plan.free.length).toBeGreaterThan(0);
    const taken = [...plan.plan.sessions, ...plan.items.flatMap((i) => i.held)];
    for (const f of plan.free) {
      expect(instantMs(f.start)).toBeGreaterThanOrEqual(instantMs(now));
      for (const t of taken) expect(instantMs(f.start) < instantMs(t.end) && instantMs(t.start) < instantMs(f.end)).toBe(false);
    }
  });
});
