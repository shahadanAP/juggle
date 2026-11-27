import { describe, expect, it } from 'vitest';
import { weeklyCapacity } from '../capacity.js';
import { applyChange } from '../changes.js';
import { course, deliverable, shift, student } from './fixtures.js';

const event = { id: 'e1', title: 'Interview', start: '2026-09-17T18:00:00Z', end: '2026-09-17T19:00:00Z' };

describe('applyChange: events', () => {
  it('adds an event without touching the original', () => {
    const input = student();
    const next = applyChange(input, { type: 'add_event', event });
    expect(next.oneOffEvents).toEqual([event]);
    expect(input).toEqual(student());
  });

  it('replaces an event that has the same id', () => {
    const later = { ...event, start: '2026-09-18T18:00:00Z', end: '2026-09-18T19:00:00Z' };
    const next = applyChange(student({ oneOffEvents: [event] }), { type: 'add_event', event: later });
    expect(next.oneOffEvents).toEqual([later]);
  });

  it('removes an event', () => {
    const next = applyChange(student({ oneOffEvents: [event] }), { type: 'remove_event', eventId: 'e1' });
    expect(next.oneOffEvents).toEqual([]);
  });
});

describe('applyChange: an added shift', () => {
  const extra = shift('2026-09-16T22:00:00Z', '2026-09-17T02:00:00Z', { id: 'extra' }); // Wed, 4 h
  const add = { type: 'add_shift', shift: extra } as const;

  it('keeps the usual shifts and takes free time away', () => {
    const next = applyChange(student(), add);
    expect(next.shifts).toEqual([{ ...extra, confirmed: false }]);
    expect(weeklyCapacity(next, '2026-09-14')).toBeCloseTo(40.5 - 4 * 0.9, 6);
  });

  it('joins the roster when that week is already confirmed', () => {
    const roster = shift('2026-09-18T20:00:00Z', '2026-09-19T00:00:00Z', { id: 'roster' });
    const next = applyChange(student({ shifts: [roster] }), add);
    expect(next.shifts).toEqual([roster, extra]);
  });
});

describe('applyChange: a confirmed roster', () => {
  const old = shift('2026-09-16T22:00:00Z', '2026-09-17T02:00:00Z', { id: 'old', confirmed: false });
  const nextWeek = shift('2026-09-23T22:00:00Z', '2026-09-24T02:00:00Z', { id: 'later' });
  const real = shift('2026-09-15T22:00:00Z', '2026-09-16T01:00:00Z', { id: 'real', confirmed: false });

  it('replaces that week only and marks the roster confirmed', () => {
    const input = student({ shifts: [old, nextWeek] });
    const next = applyChange(input, { type: 'confirm_week_shifts', weekStart: '2026-09-14', shifts: [real] });
    expect(next.shifts).toEqual([nextWeek, { ...real, confirmed: true }]);
    expect(weeklyCapacity(next, '2026-09-14')).toBeCloseTo(40.5 + 12 * 0.9, 6); // 3 h instead of 15
  });
});

describe('applyChange: other changes', () => {
  const input = student({ courses: [course({ deliverables: [deliverable(), deliverable({ id: 'd2' })] })] });

  it('replaces the deliverable with the same id', () => {
    const deferred = deliverable({ due: '2026-11-18T18:00:00Z' });
    const next = applyChange(input, { type: 'edit_deliverable', deliverable: deferred });
    expect(next.courses[0].deliverables).toEqual([deferred, deliverable({ id: 'd2' })]);
    expect(input.courses[0].deliverables[0]).toEqual(deliverable());
  });

  it('saves a check-in, adding to one already made that day', () => {
    const first = applyChange(input, { type: 'checkin', checkin: { date: '2026-09-14', results: { a: 'done', b: 'partly' } } });
    const second = applyChange(first, { type: 'checkin', checkin: { date: '2026-09-14', results: { b: 'not_done' } } });
    expect(second.checkins).toEqual([{ date: '2026-09-14', results: { a: 'done', b: 'not_done' } }]);
    expect(input.checkins).toEqual([]);
  });
});
