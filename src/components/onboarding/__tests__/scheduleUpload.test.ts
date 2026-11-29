import { describe, expect, it } from 'vitest';
import { usualWeekFromRoster } from '../scheduleWeek';

describe('usualWeekFromRoster', () => {
  it('turns read shifts into one usual week, in weekday order, with repeats from other weeks dropped', () => {
    const rows = usualWeekFromRoster(
      {
        shifts: [
          { date: '2026-09-05', start: '10:00', end: '16:00', confidence: 0.9 }, // Sat
          { date: '2026-08-31', start: '17:00', end: '21:00', confidence: 0.9 }, // Mon
          { date: '2026-09-07', start: '17:00', end: '21:00', confidence: 0.9 }, // Mon, next week: same shift
          { date: '2026-09-02', start: '22:00', end: '02:00', confidence: 0.7 }, // Wed, overnight
        ],
        warnings: [],
      },
      '2026-08-31',
      'Cafe',
    );
    expect(rows.map((r) => [r.day, r.start, r.end, r.jobLabel])).toEqual([
      ['MON', '17:00', '21:00', 'Cafe'],
      ['WED', '22:00', '02:00', 'Cafe'],
      ['SAT', '10:00', '16:00', 'Cafe'],
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
  });
});
