// Random changes on random days: rebalance must never clash, move a fixed block or lose hours.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ChangeEvent, PlanBlock } from '../../types/index.js';
import { busyTimes, overlaps } from '../busy.js';
import { buildSchedule, rebalance } from '../index.js';
import { instantMs } from '../time.js';
import { busyTerm, shift } from './fixtures.js';

const input = busyTerm();
const DAY = 86_400_000;
const at = (day: number, hour: number) => new Date(Date.parse('2026-09-07T06:00:00Z') + day * DAY + hour * 3_600_000).toISOString().replace('.000', '');

const change = fc.oneof(
  fc.record({ day: fc.integer({ min: 0, max: 80 }), hour: fc.integer({ min: 8, max: 20 }), len: fc.integer({ min: 1, max: 30 }) })
    .map(({ day, hour, len }): ChangeEvent => ({ type: 'add_event', event: { id: 'e', title: 'Event', start: at(day, hour), end: at(day, hour + len) } })),
  fc.record({ day: fc.integer({ min: 0, max: 80 }), hour: fc.integer({ min: 6, max: 16 }) })
    .map(({ day, hour }): ChangeEvent => ({ type: 'add_shift', shift: shift(at(day, hour), at(day, hour + 6), { id: 's' }) })),
);

describe('rebalance (random changes)', () => {
  it('never clashes, keeps fixed blocks and never loses hours', () => {
    fc.assert(
      fc.property(change, fc.integer({ min: 0, max: 70 }), (c, nowDay) => {
        const now = at(nowDay, 0);
        const current = buildSchedule(input, { from: at(0, 0) });
        const fixed = current.blocks.filter((b) => instantMs(b.start) < instantMs(now));
        const { input: next, result } = rebalance(input, current, c, now);
        const fresh = result.schedule.blocks.filter((b) => instantMs(b.start) >= instantMs(now));
        const busy = busyTimes(next, '2026-09-07', '2026-12-18');
        const span = (b: PlanBlock) => ({ startMs: instantMs(b.start), endMs: instantMs(b.end) });
        expect(fresh.filter((b) => busy.some((x) => overlaps(x, span(b))))).toEqual([]);
        for (const b of fixed) expect(result.schedule.blocks).toContainEqual(b);
        expect(new Set(result.schedule.blocks.map((b) => b.id)).size).toBe(result.schedule.blocks.length);
        const planned = (blocks: PlanBlock[]) => blocks.reduce((a, b) => a + (span(b).endMs - span(b).startMs), 0) / 3_600_000;
        const unplaced = result.schedule.unplaced.reduce((a, u) => a + u.hours, 0);
        const before = planned(current.blocks.filter((b) => instantMs(b.end) > instantMs(now)));
        expect(planned(fresh) + unplaced).toBeGreaterThanOrEqual(before - planned(fixed.filter((b) => instantMs(b.end) > instantMs(now))) - 1e-6);
        expect(result.diff.protectedTouched).toBe(false);
      }),
      { numRuns: 40, seed: 26 },
    );
  }, 120_000);
});
