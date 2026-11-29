import { describe, expect, it } from 'vitest';
import { busyHours, cascadeBox, durationText, categoryHours, hourRange, mergeRuns, placeDay, runHours } from '../gridModel';
import type { WeekItem } from '../weekModel';

const tz = 'America/Edmonton';
const date = '2026-10-20'; // UTC-6
const event = (id: string, from: string, to: string): WeekItem => ({
  kind: 'event', id, title: id, start: `2026-10-20T${from}:00Z`, end: `2026-10-20T${to}:00Z`,
});

describe('week grid model', () => {
  it('covers the hours the week uses, and never fewer than ten', () => {
    expect(hourRange([{ date, items: [] }], tz)).toEqual([9, 19]);
    expect(hourRange([{ date, items: [event('a', '12:00', '13:00')] }], tz)).toEqual([6, 16]);
    expect(hourRange([{ date, items: [event('a', '14:00', '15:00'), event('b', '23:00', '23:59')] }], tz)).toEqual([8, 18]);
    expect(hourRange([{ date, items: [event('a', '12:00', '13:00'), { ...event('b', '23:00', '23:59'), end: '2026-10-21T05:00:00Z' }] }], tz)).toEqual([6, 23]);
  });

  it('keeps the current hour in view after the last task ends', () => {
    const lateNow = '2026-10-21T05:11:00Z'; // Tue, Oct 20, 11:11 p.m. in Edmonton
    expect(hourRange([{ date, items: [event('a', '18:00', '20:00')] }], tz, lateNow)).toEqual([12, 24]);
    expect(hourRange([{ date, items: [] }], tz, lateNow)).toEqual([9, 24]);
  });

  it('shares the width between overlapping items and gives it back afterwards', () => {
    const placed = placeDay([event('a', '15:00', '17:00'), event('b', '16:00', '18:00'), event('c', '19:00', '20:00')], date, tz, 8, 20);
    expect(placed.map((p) => [p.item.id, p.top, p.height, p.lane, p.lanes])).toEqual([
      ['a', 1, 2, 0, 2],
      ['b', 2, 2, 1, 2],
      ['c', 5, 1, 0, 1],
    ]);
  });

  it('puts near-simultaneous or mostly-overlapping items side by side, and cascades the rest', () => {
    // Tue: a class 9:30 – 10:45, a fair 10 – 2 (starts 30 min in: side by side), a class 1 – 2:15
    // (mostly inside the fair: side by side, reusing the free column), a late event 1:50 – 4 (cascaded).
    const placed = placeDay(
      [event('acct', '15:30', '16:45'), event('fair', '16:00', '20:00'), event('sgma', '19:00', '20:15'), event('late', '19:50', '22:00')],
      date, tz, 8, 20,
    );
    const at = (id: string) => placed.find((p) => p.item.id === id)!;
    expect([at('acct').col, at('fair').col, at('acct').cols]).toEqual([0, 1, 2]);
    expect([at('sgma').col, at('sgma').depth]).toEqual([0, 0]);
    expect(at('late').depth).toBe(1); // starts well into the others, overlapping only a little of it
    expect(cascadeBox(0)).toEqual({ left: 0, width: 100 });
    expect(cascadeBox(1)).toEqual({ left: 18, width: 82 });
    expect(cascadeBox(5)).toEqual({ left: 45, width: 55 });
    expect(cascadeBox(0, 1, 2)).toEqual({ left: 50, width: 50 });
    const third = cascadeBox(0, 2, 3); // three columns would be 33%: kept at 40% and overlapping
    expect(third.width).toBe(40);
    expect(third.left).toBeCloseTo(60);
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
