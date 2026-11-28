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

  it('counts weeks from today, not from the first term week, before the term starts', () => {
    // Late November, planning a term that starts Jan 11: the first week is 7 weeks away.
    const head = weekHeadline([week('2027-01-11', 'red'), week('2027-01-18', 'green')], '2026-11-23');
    expect(head).toMatchObject({ title: 'Week of Jan 11 looks overloaded', detail: '6 h more work than free time · in 7 weeks' });
    const tight = weekHeadline([week('2027-01-11', 'amber')], '2026-11-23');
    expect(tight).toMatchObject({ title: 'A tight week is coming', detail: 'Week of Jan 11 · in 7 weeks' });
  });

  it('stays calm when every week fits', () => {
    expect(weekHeadline([week('2026-10-19', 'green')])).toMatchObject({ alarm: false, title: 'No heavy weeks in sight' });
  });
});
