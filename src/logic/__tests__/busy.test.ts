import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { busyTimes, overlaps } from '../busy.js';
import { instantAt } from '../time.js';
import { shift, student, ZONE } from './fixtures.js';

/** True when any busy time covers part of the local hour starting at `time` on `date`. */
function isBusy(input: PlannerInput, date: string, time: string): boolean {
  const startMs = instantAt(date, time, ZONE);
  const hour = { startMs, endMs: startMs + 3_600_000 };
  return busyTimes(input, date, date).some((b) => overlaps(b, hour));
}

describe('busyTimes', () => {
  const input = student(); // class Mon-Wed mornings, shifts Fri and Sat, family time Sunday

  it('blocks sleep on both sides of midnight', () => {
    expect(isBusy(input, '2026-09-17', '06:00')).toBe(true);
    expect(isBusy(input, '2026-09-17', '23:00')).toBe(true);
    expect(isBusy(input, '2026-09-17', '07:00')).toBe(false);
  });

  it('blocks classes in term weeks but not in a break week or before term', () => {
    expect(isBusy(input, '2026-09-14', '09:00')).toBe(true);
    expect(isBusy(input, '2026-11-09', '09:00')).toBe(false);
    expect(isBusy(input, '2026-08-24', '09:00')).toBe(false);
  });

  it('blocks protected time and the usual shifts', () => {
    expect(isBusy(input, '2026-09-20', '13:00')).toBe(true);
    expect(isBusy(input, '2026-09-18', '15:00')).toBe(true);
    expect(isBusy(input, '2026-09-18', '12:00')).toBe(false);
  });

  it('uses the confirmed roster instead of the usual shifts that week', () => {
    const roster = student({ shifts: [shift('2026-09-17T18:00:00Z', '2026-09-17T20:00:00Z')] }); // Thu noon
    expect(isBusy(roster, '2026-09-17', '12:00')).toBe(true);
    expect(isBusy(roster, '2026-09-18', '15:00')).toBe(false);
  });

  it('blocks unconfirmed shifts and one-off events', () => {
    const extra = student({
      shifts: [shift('2026-09-17T18:00:00Z', '2026-09-17T19:00:00Z', { confirmed: false })],
      oneOffEvents: [{ id: 'trip', title: 'Trip', start: '2026-09-17T20:00:00Z', end: '2026-09-19T06:00:00Z' }],
    });
    expect(isBusy(extra, '2026-09-17', '12:00')).toBe(true);
    expect(isBusy(extra, '2026-09-18', '10:00')).toBe(true);
  });

  it('runs biweekly time in odd weeks only', () => {
    const lab = student({
      protectedBlocks: [{ id: 'p', label: 'Lab', day: 'THU', start: '15:00', end: '17:00', recurrence: 'biweekly' }],
    });
    expect(isBusy(lab, '2026-09-17', '15:00')).toBe(true); // week 3
    expect(isBusy(lab, '2026-09-24', '15:00')).toBe(false); // week 4
  });

  it('carries a Sunday night shift into Monday morning', () => {
    const nights = student({
      shiftPatterns: [{ day: 'SUN', start: '22:00', end: '09:00', jobLabel: 'Dock', offCampus: true }],
      courses: [],
    });
    expect(isBusy(nights, '2026-09-14', '08:00')).toBe(true);
  });
});
