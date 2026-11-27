import { describe, expect, it } from 'vitest';
import type { WeekLoad } from '../../../types';
import { weekHeadline } from '../weekHeadline';

const week = (weekStart: string, status: WeekLoad['status'], extra: Partial<WeekLoad> = {}): WeekLoad => ({
  weekStart, weekNumber: 1, capacityH: 40, demandH: status === 'red' ? 46 : 20, load: 0.5, status, confidence: 'confirmed', sameDayFlags: [], offCampusH: 10, overWorkCap: false, topItems: [], ...extra,
});

describe('weekHeadline', () => {
  it('names the first overloaded week and how far off it is', () => {
    const head = weekHeadline([week('2026-10-19', 'green'), week('2026-10-26', 'red')]);
    expect(head).toMatchObject({ alarm: true, title: 'Week of Oct 26 looks overloaded', detail: '6 h more work than free time · in 1 week' });
  });

  it('warns about the 24 h work limit when nothing is overloaded', () => {
    const head = weekHeadline([week('2026-10-19', 'amber', { overWorkCap: true, offCampusH: 26 })]);
    expect(head).toMatchObject({ alarm: true, title: 'Work is over 24 h this week', fix: { kind: 'cap' } });
  });

  it('stays calm when every week fits', () => {
    expect(weekHeadline([week('2026-10-19', 'green')])).toMatchObject({ alarm: false, title: 'No heavy weeks in sight' });
  });
});
