import { describe, expect, it } from 'vitest';
import { readPhrase } from '../phrase';
import { instantAt } from '../time';

const ctx = { today: '2026-10-21' as const, zone: 'America/Edmonton', jobs: ['Cafe'] }; // a Wednesday
const ok = (t: string) => {
  const p = readPhrase(t, ctx);
  if (!p.ok) throw new Error(p.reason);
  return p.change;
};
const at = (date: string, time: string) => new Date(instantAt(date as '2026-10-22', time as '15:00', ctx.zone)).toISOString();

describe('readPhrase', () => {
  it('reads an event with a day, a start and a length', () => {
    const c = ok('Dentist tomorrow at 3pm for an hour');
    expect(c).toMatchObject({ type: 'add_event', event: { title: 'Dentist' } });
    if (c.type === 'add_event') {
      expect(new Date(c.event.start).toISOString()).toBe(at('2026-10-22', '15:00'));
      expect(new Date(c.event.end).toISOString()).toBe(at('2026-10-22', '16:00'));
    }
  });
  it('reads a range and a weekday', () => {
    const c = ok('Interview with Shopify on Friday 2-3:30pm');
    if (c.type !== 'add_event') throw new Error('kind');
    expect(c.event.title).toBe('Interview with shopify');
    expect(new Date(c.event.start).toISOString()).toBe(at('2026-10-23', '14:00'));
    expect(new Date(c.event.end).toISOString()).toBe(at('2026-10-23', '15:30'));
  });
  it('reads a shift, putting a bare end time after the start', () => {
    const c = ok('add a shift saturday 10 to 4');
    if (c.type !== 'add_shift') throw new Error('kind');
    expect(c.shift.jobLabel).toBe('Cafe');
    expect(new Date(c.shift.start).toISOString()).toBe(at('2026-10-24', '10:00'));
    expect(new Date(c.shift.end).toISOString()).toBe(at('2026-10-24', '16:00'));
  });
  it('reads a calendar date and "tonight"', () => {
    const c = ok('Study group Oct 29 at 6pm');
    if (c.type !== 'add_event') throw new Error('kind');
    expect(new Date(c.event.start).toISOString()).toBe(at('2026-10-29', '18:00'));
    const t = ok('call mum tonight');
    if (t.type !== 'add_event') throw new Error('kind');
    expect(new Date(t.event.start).toISOString()).toBe(at('2026-10-21', '18:00'));
  });
  it('says what it needs, and what it cannot do yet', () => {
    expect(readPhrase('dentist tomorrow', ctx)).toMatchObject({ ok: false, reason: expect.stringContaining('What time') });
    expect(readPhrase('move my study session to tomorrow morning', ctx)).toMatchObject({ ok: false, reason: expect.stringContaining('tap it in your week') });
    expect(readPhrase('', ctx).ok).toBe(false);
    expect(readPhrase('party at 11pm for 3 hours', ctx)).toMatchObject({ ok: false, reason: expect.stringContaining('past midnight') });
  });
  it('gives the same change for the same words', () => {
    expect(readPhrase('Dentist tomorrow at 3pm', ctx)).toEqual(readPhrase('Dentist tomorrow at 3pm', ctx));
  });
});
