import { describe, expect, it } from 'vitest';
import { busyLevel, monthDays, monthSummary, type MonthDay } from '../monthModel';
import { tzOf } from '../weekModel';
import { testInput, testSchedule } from './weekFixture';

const input = testInput();
const tz = tzOf(input);

describe('monthDays', () => {
  it('uses only the weeks a month needs, Monday first', () => {
    // Nov 2026 starts on a Sunday and ends on a Monday: six rows.
    const nov = monthDays(input, testSchedule(), '2026-11-01', tz);
    expect(nov).toHaveLength(42);
    expect(nov[0].date).toBe('2026-10-26');
    expect(nov[41].date).toBe('2026-12-06');
    // Sep 2026 starts on a Tuesday and ends on a Wednesday: five rows, no empty sixth.
    const sep = monthDays(input, testSchedule(), '2026-09-01', tz);
    expect(sep).toHaveLength(35);
    expect(sep[0].date).toBe('2026-08-31');
    // Feb 2027 starts on a Monday and has 28 days: exactly four rows.
    expect(monthDays(input, testSchedule(), '2027-02-01', tz)).toHaveLength(28);
  });

  it('marks which days belong to the month', () => {
    const sep = monthDays(input, testSchedule(), '2026-09-01', tz);
    expect(sep.find((d) => d.date === '2026-08-31')?.inMonth).toBe(false);
    expect(sep.find((d) => d.date === '2026-09-15')?.inMonth).toBe(true);
    expect(sep.filter((d) => d.inMonth)).toHaveLength(30);
  });
});

describe('busyLevel', () => {
  it('steps from free to very full', () => {
    expect([0, 1, 2, 4.9, 5, 7.9, 8, 12].map(busyLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('monthSummary', () => {
  const day = (date: string, inMonth: boolean, busy: number, due = 0): MonthDay => ({
    date,
    inMonth,
    items: [],
    busy,
    due: Array.from({ length: due }, (_, i) => ({ key: `${date}:${i}`, title: 'x', due: `${date}T12:00:00Z` })),
  });

  it('counts only the month’s own days, and finds the fullest one', () => {
    const s = monthSummary([day('2026-10-31', false, 9, 2), day('2026-11-02', true, 3, 1), day('2026-11-03', true, 6)]);
    expect(s.busy).toBe(9);
    expect(s.due).toBe(1);
    expect(s.peak).toEqual({ date: '2026-11-03', busy: 6 });
  });

  it('has no fullest day when nothing is booked', () => {
    expect(monthSummary([day('2026-11-02', true, 0)]).peak).toBeNull();
  });
});
