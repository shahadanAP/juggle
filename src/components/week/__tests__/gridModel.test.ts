import { describe, expect, it } from 'vitest';
import { busyHours, cascadeBox, durationText, categoryHours, hourRange, mergeRuns, placeDay, runHours } from '../gridModel';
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

  it('cascades overlapping items: each later one is inset once per earlier item still going', () => {
    const placed = placeDay([event('a', '15:00', '19:00'), event('b', '16:00', '18:00'), event('c', '17:00', '18:30'), event('d', '18:30', '19:00')], date, tz, 8, 20);
    expect(placed.map((p) => [p.item.id, p.depth])).toEqual([['a', 0], ['b', 1], ['c', 2], ['d', 1]]);
    expect(cascadeBox(0)).toEqual({ left: 0, width: 100 });
    expect(cascadeBox(1)).toEqual({ left: 18, width: 82 });
    expect(cascadeBox(5)).toEqual({ left: 45, width: 55 });
  });

  it('merges back-to-back blocks of the same task into one run, and nothing else', () => {
    const block = (id: string, taskId: string, from: string, to: string): WeekItem => ({
      kind: 'block', id, title: id, start: `2026-10-20T${from}:00Z`, end: `2026-10-20T${to}:00Z`,
      block: { id, taskId, title: id, kind: 'study', start: `2026-10-20T${from}:00Z`, end: `2026-10-20T${to}:00Z`, pinned: false, done: false },
    });
    const runs = mergeRuns([
      block('p1', 'prep', '18:00', '19:30'),
      block('p2', 'prep', '19:30', '21:00'),
      block('p3', 'prep', '21:30', '23:00'), // 30 min gap: still one run
      block('p4', 'prep', '23:45', '23:59'), // 45 min gap: a new run
      block('o1', 'other', '15:00', '16:00'),
      block('o2', 'other', '16:15', '17:00'), // a class sits in the gap: kept apart
      event('class', '16:00', '16:15'),
    ]);
    expect(runs.map((r) => r.items.map((i) => i.id))).toEqual([['o1'], ['class'], ['o2'], ['p1', 'p2', 'p3'], ['p4']]);
    const prep = runs[3];
    expect([prep.start, prep.end]).toEqual(['2026-10-20T18:00:00Z', '2026-10-20T23:00:00Z']);
    expect(runHours(prep)).toBe(4.5);
    // On the grid the run is one box from 12 to 5 pm local.
    const box = placeDay(prep.items, date, tz, 8, 20)[0];
    expect([box.run.items.length, box.top, box.height]).toEqual([3, 4, 5]);
  });

  it('writes lengths without decimals', () => {
    expect([durationText(0.75), durationText(2), durationText(2.75), durationText(4.5)]).toEqual(['45 min', '2 h', '2 h 45 min', '4 h 30 min']);
  });

  it('adds up hours by kind, leaving personal time out of the busy total', () => {
    const rest: WeekItem = { ...event('p', '20:00', '22:00'), kind: 'protected' };
    const items = [event('a', '15:00', '17:00'), rest];
    expect(categoryHours(items)).toMatchObject({ event: 2, personal: 2 });
    expect(busyHours(items)).toBe(2);
  });
});
