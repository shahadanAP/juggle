import { describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { activityRows, hourlyLoad, loadTotals } from '../dayLoadModel';

const tz = 'America/Edmonton'; // UTC-7 in late November
const cls: WeekItem = { kind: 'class', id: 'c', title: 'FNCE 341', detail: '', start: '2026-11-27T16:00:00Z', end: '2026-11-27T17:30:00Z' };
const shift: WeekItem = { kind: 'shift', id: 's', title: 'Cafe', projected: true, offCampus: true, start: '2026-11-28T00:00:00Z', end: '2026-11-28T04:00:00Z' };
const event: WeekItem = { kind: 'event', id: 'e', title: 'Dinner', start: '2026-11-28T00:30:00Z', end: '2026-11-28T01:30:00Z' };

describe('hourlyLoad', () => {
  it('covers 7 am to 11 pm in local hours', () => {
    const hours = hourlyLoad([cls], '2026-11-27', tz);
    expect(hours).toHaveLength(16);
    expect(hours[0].start).toBe('2026-11-27T14:00:00.000Z');
  });

  it('splits an item across the hours it touches', () => {
    const hours = hourlyLoad([cls], '2026-11-27', tz);
    expect(hours[2].minutes.class).toBe(60); // 9 am
    expect(hours[3].minutes.class).toBe(30); // 10 am
  });

  it('never books more than 60 minutes in an hour', () => {
    const hours = hourlyLoad([shift, event], '2026-11-27', tz);
    const fivePm = hours[10];
    expect(fivePm.minutes.work + fivePm.minutes.personal).toBe(60);
  });

  it('adds up hours per kind', () => {
    const totals = loadTotals(hourlyLoad([cls, shift], '2026-11-27', tz));
    expect(totals).toEqual({ class: 1.5, work: 4, study: 0, personal: 0 });
  });
});

describe('activityRows', () => {
  it('names each activity once, earliest first, with all its stretches', () => {
    const again: WeekItem = { ...cls, id: 'c2', start: '2026-11-27T20:00:00Z', end: '2026-11-27T21:00:00Z' };
    const rows = activityRows([shift, again, cls]);
    expect(rows.map((r) => [r.name, r.kind, r.spans.length])).toEqual([
      ['FNCE 341', 'class', 2],
      ['Cafe', 'work', 1],
    ]);
  });
});
