import { describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { hourlyLoad, loadTotals } from '../dayLoadModel';

const tz = 'America/Edmonton'; // UTC-6 on Oct 27 in every version of the time-zone data
const cls: WeekItem = { kind: 'class', id: 'c', title: 'FNCE 341', detail: '', start: '2026-10-27T15:00:00Z', end: '2026-10-27T16:30:00Z' };
const shift: WeekItem = { kind: 'shift', id: 's', title: 'Cafe', projected: true, offCampus: true, start: '2026-10-27T23:00:00Z', end: '2026-10-28T03:00:00Z' };
const event: WeekItem = { kind: 'event', id: 'e', title: 'Dinner', start: '2026-10-27T23:30:00Z', end: '2026-10-28T00:30:00Z' };

describe('hourlyLoad', () => {
  it('covers 7 am to 11 pm in local hours', () => {
    const hours = hourlyLoad([cls], '2026-10-27', tz);
    expect(hours).toHaveLength(16);
    expect(hours[0].start).toBe('2026-10-27T13:00:00.000Z');
  });

  it('widens to show the current time late at night or early in the morning', () => {
    expect(hourlyLoad([cls], '2026-10-27', tz, '2026-10-28T05:30:00Z')).toHaveLength(17); // 11:30 pm
    expect(hourlyLoad([cls], '2026-10-27', tz, '2026-10-27T11:00:00Z')).toHaveLength(18); // 5 am
  });

  it('splits an item across the hours it touches', () => {
    const hours = hourlyLoad([cls], '2026-10-27', tz);
    expect(hours[2].minutes.class).toBe(60); // 9 am
    expect(hours[3].minutes.class).toBe(30); // 10 am
  });

  it('never books more than 60 minutes in an hour', () => {
    const hours = hourlyLoad([shift, event], '2026-10-27', tz);
    const fivePm = hours[10];
    expect(fivePm.minutes.work + fivePm.minutes.event).toBe(60);
  });

  it('adds up hours per kind', () => {
    const totals = loadTotals(hourlyLoad([cls, shift], '2026-10-27', tz));
    expect(totals).toEqual({ class: 1.5, study: 0, work: 4, apply: 0, exam: 0, event: 0, personal: 0 });
  });
});
