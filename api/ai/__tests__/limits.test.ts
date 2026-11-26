// @vitest-environment node
import { DateTime } from 'luxon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { periodKey, recordUse, underLimit } from '../_lib/limits.js';

const { getTier, getUsageCount, setUsageCount } = vi.hoisted(() => ({
  getTier: vi.fn(),
  getUsageCount: vi.fn(),
  setUsageCount: vi.fn(),
}));
vi.mock('../_lib/db.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../_lib/db.js')>()),
  getTier,
  getUsageCount,
  setUsageCount,
}));

const utc = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' });
const student = { userId: 'user-1' };
// Mid-November 2026, Calgary time: ISO week 47 of 2026, Fall term.
const NOW = utc('2026-11-18T18:00:00Z');

beforeEach(() => {
  delete process.env.PILOT_UNLOCK;
  getTier.mockReset().mockResolvedValue('free');
  getUsageCount.mockReset().mockResolvedValue(0);
  setUsageCount.mockReset().mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('periodKey (Calgary time)', () => {
  it('uses the ISO week for explanations', () => {
    expect(periodKey('explain', NOW)).toBe('2026-W47');
  });

  it('keeps the last days of a year in ISO week 53 of that week-year', () => {
    expect(periodKey('explain', utc('2026-12-31T18:00:00Z'))).toBe('2026-W53');
    expect(periodKey('explain', utc('2027-01-02T18:00:00Z'))).toBe('2026-W53');
    expect(periodKey('explain', utc('2027-01-05T18:00:00Z'))).toBe('2027-W01');
  });

  it.each([
    ['2026-04-30T18:00:00Z', '2026-winter'],
    ['2026-05-01T18:00:00Z', '2026-spring'],
    ['2026-08-31T18:00:00Z', '2026-spring'],
    ['2026-09-01T18:00:00Z', '2026-fall'],
    ['2027-01-01T18:00:00Z', '2027-winter'],
  ])('puts %s in the %s syllabus term', (iso, key) => {
    expect(periodKey('syllabus', utc(iso))).toBe(key);
  });

  it('decides by the Calgary date, not the UTC date', () => {
    // 03:00 UTC on Jan 1 is still Dec 31 in Calgary.
    expect(periodKey('syllabus', utc('2027-01-01T03:00:00Z'))).toBe('2026-fall');
  });
});

describe('underLimit', () => {
  it('allows a free student under the limit and refuses at it', async () => {
    getUsageCount.mockResolvedValueOnce(2);
    await expect(underLimit(student, 'explain', NOW)).resolves.toBe(true);
    getUsageCount.mockResolvedValueOnce(3);
    await expect(underLimit(student, 'explain', NOW)).resolves.toBe(false);
    getUsageCount.mockResolvedValueOnce(5);
    await expect(underLimit(student, 'syllabus', NOW)).resolves.toBe(false);
    expect(getUsageCount).toHaveBeenLastCalledWith('user-1', '2026-fall', 'syllabus');
  });

  it.each(['pro', 'licensed'])('never limits %s students', async (tier) => {
    getTier.mockResolvedValue(tier);
    getUsageCount.mockResolvedValue(99);
    await expect(underLimit(student, 'explain', NOW)).resolves.toBe(true);
  });

  it('is off when PILOT_UNLOCK=true, without touching the database', async () => {
    process.env.PILOT_UNLOCK = 'true';
    await expect(underLimit(student, 'syllabus', NOW)).resolves.toBe(true);
    expect(getTier).not.toHaveBeenCalled();
  });

  it('does not count the demo (no caller)', async () => {
    await expect(underLimit(null, 'explain', NOW)).resolves.toBe(true);
    expect(getTier).not.toHaveBeenCalled();
  });

  it('allows the call when the database fails (fail open)', async () => {
    getTier.mockRejectedValue(new Error('down'));
    await expect(underLimit(student, 'explain', NOW)).resolves.toBe(true);
  });
});

describe('recordUse', () => {
  it('adds one to this period’s counter', async () => {
    getUsageCount.mockResolvedValue(2);
    await recordUse(student, 'explain', NOW);
    expect(setUsageCount).toHaveBeenCalledWith('user-1', '2026-W47', 'explain', 3);
  });

  it('does nothing for the demo and never throws on a database error', async () => {
    await recordUse(null, 'explain', NOW);
    expect(setUsageCount).not.toHaveBeenCalled();
    getUsageCount.mockRejectedValue(new Error('down'));
    await expect(recordUse(student, 'explain', NOW)).resolves.toBeUndefined();
  });
});
