// Checks seed/rosters/labels.json (Task 7): shape, one label per image, Monday weeks, shifts inside the week.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DateTime } from 'luxon';
import labelsJson from '../rosters/labels.json';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const labelsSchema = z.array(z.strictObject({
  file: z.string().regex(/^r\d{2}_[a-z0-9_]+\.(png|jpg)$/),
  kind: z.enum(['printed', 'screenshot', 'photo']),
  rosterName: z.string().min(1),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shifts: z.array(z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: hhmm, end: hhmm })).min(1),
}));

const dir = join(__dirname, '..', 'rosters');

describe('seed/rosters/labels.json', () => {
  const labels = labelsSchema.parse(labelsJson);

  it('has 15 rosters, each image present (and under the 3 MB request limit), and no unlabelled images', () => {
    expect(labels).toHaveLength(15);
    for (const l of labels) {
      expect(existsSync(join(dir, l.file)), l.file).toBe(true);
      expect(statSync(join(dir, l.file)).size, l.file).toBeLessThan(3 * 1024 * 1024);
    }
    const images = readdirSync(dir).filter((f) => /\.(png|jpg)$/.test(f)).sort();
    expect(labels.map((l) => l.file).sort()).toEqual(images);
  });

  it('covers printed, screenshot and photo rosters', () => {
    for (const kind of ['printed', 'screenshot', 'photo'] as const) {
      expect(labels.filter((l) => l.kind === kind).length, kind).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses Monday week starts and shift dates inside that week', () => {
    for (const l of labels) {
      const ws = DateTime.fromISO(l.weekStart);
      expect(ws.weekday, l.file).toBe(1);
      for (const s of l.shifts) {
        const days = DateTime.fromISO(s.date).diff(ws, 'days').days;
        expect(days >= 0 && days <= 6, `${l.file} ${s.date}`).toBe(true);
        expect(s.start, `${l.file} ${s.date}`).not.toBe(s.end);
      }
    }
  });

  it('has no overlapping shifts for the same person on the same day', () => {
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    for (const l of labels) {
      const spans = l.shifts.map((s) => {
        const start = DateTime.fromISO(s.date).toMillis() / 60_000 + toMin(s.start);
        const end = start + ((toMin(s.end) - toMin(s.start) + 1440) % 1440);
        return { start, end };
      }).sort((a, b) => a.start - b.start);
      for (let i = 1; i < spans.length; i++) expect(spans[i].start, l.file).toBeGreaterThanOrEqual(spans[i - 1].end);
    }
  });
});
