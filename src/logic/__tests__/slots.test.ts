import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { studySlots } from '../slots.js';
import { instantAt, toIso } from '../time.js';
import { student, ZONE } from './fixtures.js';

const free = (over: Partial<PlannerInput> = {}) =>
  student({ courses: [], shiftPatterns: [], protectedBlocks: [], ...over });

/** Local start times of the slots on one date. */
function startsOn(input: PlannerInput, date: string, fromTime = '00:00', step = 60): string[] {
  const slots = studySlots(input, instantAt(date, fromTime, ZONE), instantAt(date, '23:59', ZONE), step);
  return slots.map((s) => new Date(s.startMs).toLocaleTimeString('en-GB', { timeZone: ZONE }).slice(0, 5));
}

describe('studySlots', () => {
  it('gives whole hours inside the preferred study hours', () => {
    const starts = startsOn(free(), '2026-09-17');
    expect(starts[0]).toBe('08:00');
    expect(starts.at(-1)).toBe('21:00');
    expect(starts).toHaveLength(14);
  });

  it('rounds a half-hour preference up to the next whole hour', () => {
    const input = free();
    input.profile.preferredStudyStart = '08:30';
    input.profile.preferredStudyEnd = '11:30';
    expect(startsOn(input, '2026-09-17')).toEqual(['09:00', '10:00']);
  });

  it('never starts before the from time', () => {
    expect(startsOn(free(), '2026-09-17', '19:15')).toEqual(['20:00', '21:00']);
  });

  it('skips busy time', () => {
    expect(startsOn(student(), '2026-09-14')).not.toContain('12:00'); // class until 13:00
    expect(startsOn(student(), '2026-09-14')).toContain('13:00');
  });

  it.each(['2026-03-08', '2025-11-02'])('keeps wall-clock hours on the clock change of %s', (date) => {
    const input = free();
    input.profile.sleepStart = '12:00';
    input.profile.sleepEnd = '12:00';
    input.profile.preferredStudyStart = '00:00';
    input.profile.preferredStudyEnd = '05:00';
    const starts = startsOn(input, date);
    expect(new Set(starts).size).toBe(starts.length);
    expect(starts.at(-1)).toBe('04:00');
  });

  it('can use a 30-minute grid that keeps half-hour preferences', () => {
    const input = free();
    input.profile.preferredStudyStart = '08:30';
    input.profile.preferredStudyEnd = '10:00';
    expect(startsOn(input, '2026-09-17', '00:00', 30)).toEqual(['08:30', '09:00', '09:30']);
  });

  it.each(['2026-03-08', '2025-11-02'])('keeps half-hour slots unique on the clock change of %s', (date) => {
    const input = free();
    input.profile.sleepStart = '12:00';
    input.profile.sleepEnd = '12:00';
    input.profile.preferredStudyStart = '00:00';
    input.profile.preferredStudyEnd = '04:00';
    const starts = startsOn(input, date, '00:00', 30);
    expect(new Set(starts).size).toBe(starts.length);
    expect(starts.at(-1)).toBe('03:30');
  });

  it('writes UTC times without milliseconds', () => {
    expect(toIso(instantAt('2026-09-17', '08:00', ZONE))).toBe('2026-09-17T14:00:00Z');
  });
});
