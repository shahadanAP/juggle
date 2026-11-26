import { describe, expect, it } from 'vitest';
import { applyChange } from '../changes';
import { student } from './fixtures';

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
