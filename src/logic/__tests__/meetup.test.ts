import { describe, expect, it } from 'vitest';
import { student } from './fixtures';
import { commonTimes, freeShare, readShareCode, shareCode, type FreeShare } from '../meetup';

const share = (name: string, mon: [number, number][], tz = 'America/Edmonton'): FreeShare => ({
  v: 1,
  name,
  tz,
  weekStart: '2026-10-19',
  days: [mon, [], [], [], [], [], []],
});

describe('share codes', () => {
  it('round-trips, including names with accents', () => {
    const s = share('Zoë', [[540, 660]]);
    expect(readShareCode(`here: ${shareCode(s)} thanks`)).toEqual(s);
  });
  it('refuses anything that is not a whole, sensible share', () => {
    expect(readShareCode('hello')).toBeNull();
    expect(readShareCode('JGL1.@@@')).toBeNull();
    const bad = shareCode(share('A', [[700, 600]])); // ends before it starts
    expect(readShareCode(bad)).toBeNull();
  });
});

describe('commonTimes', () => {
  it('finds the stretch everyone shares, longest first, and drops short ones', () => {
    const a = share('A', [[540, 720], [780, 840]]); // 9-12, 1-2
    const b = share('B', [[600, 660], [780, 900]]); // 10-11, 1-3
    const c = share('C', [[570, 700]]); //             9:30-11:40
    const two = commonTimes([a, b]);
    expect(two.map((t) => t.hours)).toEqual([1, 1]);
    expect(commonTimes([a, b, c], 60).map((t) => t.hours)).toEqual([1]);
    expect(commonTimes([a, b, c], 90)).toEqual([]);
  });
  it('lines people up across time zones', () => {
    const edmonton = share('A', [[540, 660]]); // 9-11 Edmonton = 11-13 Toronto
    const toronto = share('B', [[660, 780]], 'America/Toronto');
    expect(commonTimes([edmonton, toronto], 60)[0].hours).toBe(2);
  });
  it('has nothing for no one, or for different weeks', () => {
    expect(commonTimes([])).toEqual([]);
    expect(commonTimes([share('A', [[540, 660]]), { ...share('B', [[540, 660]]), weekStart: '2026-10-26' }])).toEqual([]);
  });
});

describe('freeShare', () => {
  it('lists daytime gaps outside classes, with no detail about what filled the rest', () => {
    // the default student has class Mon-Wed 9 to 13 or 14, so Monday's free time is before and after it
    const mine = freeShare(student(), '2026-10-21', 'Me');
    expect(mine.weekStart).toBe('2026-10-19');
    expect(mine.days).toHaveLength(7);
    const monday = mine.days[0];
    expect(monday.every(([s, e]) => e - s >= 60 && s >= 480 && e <= 1320)).toBe(true);
    expect(monday.some(([s, e]) => s < 540 && e > 540)).toBe(false); // nothing runs across the 9 am class
    expect(JSON.stringify(mine)).not.toMatch(/FNCE|Cafe|class/i);
  });
});
