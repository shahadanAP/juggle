import { describe, expect, it } from 'vitest';
import { busyHours, categoryHours, hourRange, placeDay } from '../gridModel';
import type { WeekItem } from '../weekModel';

const tz = 'America/Edmonton';
const date = '2026-10-20'; // UTC-6
const event = (id: string, from: string, to: string): WeekItem => ({
  kind: 'event', id, title: id, start: `2026-10-20T${from}:00Z`, end: `2026-10-20T${to}:00Z`,
});

describe('week grid model', () => {
  it('covers at least 8 am to 8 pm and widens for early or late items', () => {
    expect(hourRange([{ date, items: [] }], tz)).toEqual([8, 20]);
    expect(hourRange([{ date, items: [event('a', '12:00', '13:00')] }], tz)).toEqual([6, 20]);
  });

  it('shares the width between overlapping items and gives it back afterwards', () => {
    const placed = placeDay([event('a', '15:00', '17:00'), event('b', '16:00', '18:00'), event('c', '19:00', '20:00')], date, tz, 8, 20);
    expect(placed.map((p) => [p.item.id, p.top, p.height, p.lane, p.lanes])).toEqual([
      ['a', 1, 2, 0, 2],
      ['b', 2, 2, 1, 2],
      ['c', 5, 1, 0, 1],
    ]);
  });

  it('adds up hours by kind, leaving personal time out of the busy total', () => {
    const rest: WeekItem = { ...event('p', '20:00', '22:00'), kind: 'protected' };
    const items = [event('a', '15:00', '17:00'), rest];
    expect(categoryHours(items)).toMatchObject({ event: 2, personal: 2 });
    expect(busyHours(items)).toBe(2);
  });
});
