import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDayTime,
  formatHours,
  formatPercent,
  formatTime,
  formatTimeRange,
  formatWeekLabel,
  formatWeekRange,
  hoursBetween,
  localToUtcIso,
  toLocalDate,
  weekStartOf,
} from '../format';

describe('format', () => {
  it('formats hours and percentages', () => {
    expect(formatHours(0)).toBe('0 h');
    expect(formatHours(0.5)).toBe('30 min');
    expect(formatHours(1)).toBe('1 h');
    expect(formatHours(40.5)).toBe('40.5 h');
    expect(formatHours(2.25)).toBe('2.3 h');
    expect(formatPercent(1.124)).toBe('112%');
    expect(formatPercent(0.85)).toBe('85%');
  });

  it('shows UTC instants in local time, across DST', () => {
    expect(formatDate('2026-10-22T00:00:00Z')).toBe('Wed, Oct 21');
    expect(formatTime('2026-10-22T00:00:00Z')).toBe('6 pm');
    expect(formatTime('2026-11-21T01:30:00Z', 'America/Denver')).toBe('6:30 pm'); // a zone that still changes clocks
    expect(formatDayTime('2026-10-22T15:00:00Z')).toBe('Thu 9 am');
    expect(formatDateTime('2026-10-22T00:00:00Z')).toBe('Wed, Oct 21, 6 pm');
    expect(formatTimeRange('2026-10-22T00:00:00Z', '2026-10-22T02:00:00Z')).toBe('6 – 8 pm');
    expect(formatTimeRange('2026-10-22T17:00:00Z', '2026-10-22T19:00:00Z')).toBe('11 am – 1 pm');
    expect(formatDate('2026-10-21', undefined, { year: true })).toBe('Wed, Oct 21, 2026');
  });

  it('formats week ranges and labels', () => {
    expect(formatWeekRange('2026-10-19')).toBe('Oct 19 – 25');
    expect(formatWeekRange('2026-10-26')).toBe('Oct 26 – Nov 1');
    expect(formatWeekLabel(8, '2026-10-26')).toBe('Week 8 · Oct 26 – Nov 1');
  });

  it('converts between local and UTC', () => {
    expect(localToUtcIso('2026-10-21', '18:00')).toBe('2026-10-22T00:00:00Z');
    expect(localToUtcIso('2026-11-20', '18:00', 'America/Denver')).toBe('2026-11-21T01:00:00Z');
    expect(toLocalDate('2026-10-22T00:00:00Z')).toBe('2026-10-21');
    expect(weekStartOf('2026-11-01T20:00:00Z')).toBe('2026-10-26');
    expect(weekStartOf('2026-11-02')).toBe('2026-11-02');
    expect(hoursBetween('2026-11-01T04:00:00Z', '2026-11-01T13:00:00Z')).toBe(9);
  });

  it('never throws on bad input', () => {
    expect(formatDate('nope')).toBe('–');
    expect(formatTime('nope')).toBe('–');
    expect(formatHours(Number.NaN)).toBe('–');
  });

  it('remembered results match fresh ones and never mix up zones or options', () => {
    // Before Nov 1, 2026, so old and new tz data agree (Alberta is UTC-6 year-round after that).
    const v = '2026-10-25T20:30:00Z';
    for (let i = 0; i < 3; i++) {
      expect(formatTime(v)).toBe('2:30 pm');
      expect(formatTime(v, 'America/Toronto')).toBe('4:30 pm');
      expect(formatDate(v)).toBe('Sun, Oct 25');
      expect(formatDate(v, undefined, { year: true })).toBe('Sun, Oct 25, 2026');
      expect(formatDate(v, undefined, { weekday: false })).toBe('Oct 25');
      expect(formatDate(v, undefined, { year: true, weekday: false })).toBe('Oct 25, 2026');
      expect(formatDayTime(v)).toBe('Sun 2:30 pm');
      expect(toLocalDate('2026-10-22T00:00:00Z')).toBe('2026-10-21');
      expect(toLocalDate('2026-10-22T00:00:00Z', 'UTC')).toBe('2026-10-22');
      expect(weekStartOf('2026-11-02T03:00:00Z')).toBe('2026-10-26');
      expect(weekStartOf('2026-11-02T03:00:00Z', 'UTC')).toBe('2026-11-02');
      expect(localToUtcIso('2026-10-21', '18:00')).toBe('2026-10-22T00:00:00Z');
      expect(localToUtcIso('2026-10-21', '18:00', 'UTC')).toBe('2026-10-21T18:00:00Z');
      expect(formatWeekRange('2026-10-26')).toBe('Oct 26 – Nov 1');
      expect(formatTime(v, 'Not/AZone')).toBe('–');
    }
  });
});
