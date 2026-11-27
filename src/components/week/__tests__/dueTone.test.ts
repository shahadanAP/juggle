import { describe, expect, it } from 'vitest';
import { dueRows, dueTimeLabel, dueTone, nearestTone } from '../dueTone';

const tz = 'America/Edmonton';

describe('due tone', () => {
  it('says how close a deadline is in local days', () => {
    const today = '2026-10-28';
    expect(dueTone('2026-10-28T19:00:00Z', today, tz)).toBe('today'); // 1 pm
    expect(dueTone('2026-10-30T05:59:00Z', today, tz)).toBe('tomorrow'); // Thu 11:59 pm local
    expect(dueTone('2026-11-02T19:00:00Z', today, tz)).toBe('later');
    expect(dueTone('2026-10-27T19:00:00Z', today, tz)).toBe('past');
    expect(nearestTone(['2026-11-02T19:00:00Z', '2026-10-29T19:00:00Z'], today, tz)).toBe('tomorrow');
    expect(nearestTone([], today, tz)).toBeNull();
  });

  it('is "now" only within three hours, and end-of-day deadlines read "Tonight" or no time', () => {
    const today = '2026-10-28';
    expect(dueTone('2026-10-28T19:00:00Z', today, tz, '2026-10-28T17:00:00Z')).toBe('now'); // 2 h left
    expect(dueTone('2026-10-28T19:00:00Z', today, tz, '2026-10-28T15:00:00Z')).toBe('today'); // 4 h left
    expect(dueTimeLabel('2026-10-29T05:59:00Z', today, tz)).toBe('Tonight'); // 11:59 pm local
    expect(dueTimeLabel('2026-10-30T05:59:00Z', today, tz)).toBe('');
    expect(dueTimeLabel('2026-10-28T19:00:00Z', today, tz)).toBe('1 pm');
  });

  it('folds more than three deadlines into two chips and a "+n more" row', () => {
    expect([dueRows(0, false), dueRows(3, false), dueRows(4, false), dueRows(4, true)]).toEqual([0, 3, 3, 5]);
  });
});
