// Task 5 (docs/tasks/william.md): Auto-Rebalance and daily check-in carry-over.
// Uses Priya's semester. Skipped while src/logic still has the placeholders; switches on by itself.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DateTime } from 'luxon';
import { buildSchedule, rebalance } from '../src/logic';
import type { ChangeEvent, PlannerInput, ScheduleResult } from '../src/types';
import priyaJson from '../seed/priya.json';

const priya = priyaJson as unknown as PlannerInput; // shape checked in seed/__tests__/validate.test.ts
const NOW = '2026-10-19T14:00:00Z'; // Mon Oct 19, 8:00 am in Calgary
const ms = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).toMillis();
const iso = (t: number) => DateTime.fromMillis(t, { zone: 'utc' }).toISO({ suppressMilliseconds: true }) as string;
const DAY = 86_400_000;
const hours = (b: { start: string; end: string }) => (ms(b.end) - ms(b.start)) / 3_600_000;
const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

function implemented(): boolean {
  try {
    const current = buildSchedule(priya, { from: NOW });
    rebalance(priya, current, { type: 'remove_event', eventId: 'none' }, NOW);
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}

/** Blocks the rebalancer is allowed to move: not done/pinned, after now, within 21 days. */
const movable = (s: ScheduleResult, now: string) =>
  s.blocks.filter((b) => !b.done && !b.pinned && ms(b.start) >= ms(now) && ms(b.start) <= ms(now) + 21 * DAY);

describe.skipIf(!implemented())('rebalance (Priya, now = Mon Oct 19 8 am)', () => {
  const current = () => buildSchedule(structuredClone(priya), { from: NOW });

  it('an event on top of a block moves that block (it shows up in diff.moved) and nothing overlaps the event', () => {
    const base = current();
    const candidates = movable(base, NOW).filter((b) => ms(b.start) >= ms(NOW) + 2 * DAY);
    expect(candidates.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: candidates.length - 1 }), (i) => {
        const target = candidates[i];
        const event = { id: `test-event-${i}`, title: 'Dentist', start: target.start, end: target.end };
        const { result } = rebalance(structuredClone(priya), structuredClone(base), { type: 'add_event', event }, NOW);
        expect(result.diff.moved.map((m) => m.blockId)).toContain(target.id);
        const moved = result.diff.moved.find((m) => m.blockId === target.id)!;
        expect(moved.from).toEqual({ start: target.start, end: target.end });
        expect(result.schedule.blocks.filter((b) => overlaps(b, event)).map((b) => b.id)).toEqual([]);
      }),
      { numRuns: Math.min(25, candidates.length) },
    );
  }, 120_000);

  it('never touches protected time, for every kind of change', () => {
    const base = current();
    const block = movable(base, NOW)[0];
    const deliverable = priya.courses[0].deliverables.find((d) => d.status === 'scheduled' && d.due)!;
    const changes: ChangeEvent[] = [
      { type: 'add_event', event: { id: 'e1', title: 'Interview', start: block.start, end: block.end } },
      { type: 'remove_event', eventId: priya.oneOffEvents[0].id },
      { type: 'add_shift', shift: { id: 's1', jobLabel: 'Cafe', offCampus: true, start: '2026-10-22T23:00:00Z', end: '2026-10-23T03:00:00Z', confirmed: true } },
      { type: 'confirm_week_shifts', weekStart: '2026-10-26', shifts: [
        { id: 's2', jobLabel: 'Cafe', offCampus: true, start: '2026-10-30T23:00:00Z', end: '2026-10-31T03:00:00Z', confirmed: true },
      ] },
      { type: 'edit_deliverable', deliverable: { ...deliverable, due: iso(ms(deliverable.due!) + 2 * DAY) } },
      { type: 'checkin', checkin: { date: '2026-10-19', results: { [block.id]: 'not_done' } } },
    ];
    for (const change of changes) {
      const { result } = rebalance(structuredClone(priya), structuredClone(base), change, NOW);
      expect(result.diff.protectedTouched, change.type).toBe(false);
    }
  }, 120_000);

  it('leaves blocks more than 21 days out exactly where they were', () => {
    const base = current();
    const target = movable(base, NOW)[0];
    const far = base.blocks.filter((b) => ms(b.start) > ms(NOW) + 21 * DAY);
    expect(far.length).toBeGreaterThan(0);
    const { result } = rebalance(structuredClone(priya), structuredClone(base), {
      type: 'add_event', event: { id: 'e1', title: 'Doctor', start: target.start, end: target.end },
    }, NOW);
    const after = new Map(result.schedule.blocks.map((b) => [b.id, b]));
    for (const b of far) expect(after.get(b.id), b.id).toEqual(b);
  }, 120_000);

  it('never moves done or pinned blocks, or blocks that already started', () => {
    const base = current();
    const later = iso(ms(NOW) + 2 * DAY); // rebalance two days later: the first two days are in the past
    const locked = base.blocks.map((b, i) => (i % 3 === 0 ? { ...b, done: true } : i % 5 === 0 ? { ...b, pinned: true } : b));
    const marked: ScheduleResult = { ...base, blocks: locked };
    const target = movable(marked, later)[0];
    const { result } = rebalance(structuredClone(priya), structuredClone(marked), {
      type: 'add_event', event: { id: 'e1', title: 'Doctor', start: target.start, end: target.end },
    }, later);
    const after = new Map(result.schedule.blocks.map((b) => [b.id, b]));
    const mustStay = locked.filter((b) => b.done || b.pinned || ms(b.start) < ms(later));
    expect(mustStay.length).toBeGreaterThan(0);
    for (const b of mustStay) expect(after.get(b.id), b.id).toEqual(b);
    for (const m of result.diff.moved) expect(mustStay.map((b) => b.id)).not.toContain(m.blockId);
  }, 120_000);

  it('keeps undo data complete: the old schedule and input are left exactly as they were', () => {
    const input = structuredClone(priya);
    const base = current();
    const before = structuredClone(base);
    const inputBefore = structuredClone(input);
    const target = movable(base, NOW)[0];
    const { result } = rebalance(input, base, {
      type: 'add_event', event: { id: 'e1', title: 'Doctor', start: target.start, end: target.end },
    }, NOW);
    expect(base).toEqual(before);
    expect(input).toEqual(inputBefore);
    expect(result.schedule).not.toEqual(before);
  }, 120_000);
});

describe.skipIf(!implemented())('daily check-in carry-over (FR-24)', () => {
  it('not_done and partly create carry-over hours that are never dropped', () => {
    const base = buildSchedule(structuredClone(priya), { from: NOW });
    const [a, b] = base.blocks.filter((x) => !x.done && !x.pinned).slice(0, 2);
    const date = DateTime.fromISO(b.start, { zone: 'utc' }).setZone(priya.profile.timezone).toISODate() as string;
    const after = iso(ms(b.end) + 3_600_000);
    const checkin = { date, results: { [a.id]: 'not_done' as const, [b.id]: 'partly' as const } };

    const { input, result } = rebalance(structuredClone(priya), structuredClone(base), { type: 'checkin', checkin }, after);

    // One check-in per day: a second one for the same date is merged into that day's entry.
    const saved = input.checkins.filter((c) => c.date === date);
    expect(saved).toHaveLength(1);
    expect(saved[0].results).toMatchObject(checkin.results);
    const carried = (blockId: string) =>
      result.schedule.blocks.filter((x) => x.taskId === `carry:${blockId}`).reduce((s, x) => s + hours(x), 0) +
      result.schedule.unplaced.filter((u) => u.taskId === `carry:${blockId}`).reduce((s, u) => s + u.hours, 0);
    expect(carried(a.id)).toBeCloseTo(hours(a), 6); // not_done: all of it
    expect(carried(b.id)).toBeCloseTo(Math.ceil((hours(b) / 2) * 2) / 2, 6); // partly: half, rounded up to 30 min
    expect(result.diff.protectedTouched).toBe(false);
  }, 120_000);

  it('a done check-in marks the block done and adds no carry-over', () => {
    const base = buildSchedule(structuredClone(priya), { from: NOW });
    const a = base.blocks.find((x) => !x.done && !x.pinned)!;
    const date = DateTime.fromISO(a.start, { zone: 'utc' }).setZone(priya.profile.timezone).toISODate() as string;
    const { result } = rebalance(structuredClone(priya), structuredClone(base), {
      type: 'checkin', checkin: { date, results: { [a.id]: 'done' } },
    }, iso(ms(a.end) + 3_600_000));
    expect(result.schedule.blocks.find((x) => x.id === a.id)?.done).toBe(true);
    expect(result.schedule.blocks.some((x) => x.taskId === `carry:${a.id}`)).toBe(false);
  }, 120_000);
});

it('the rebalance tests are wired up (they switch on once src/logic is implemented)', () => {
  expect(typeof rebalance).toBe('function');
});
