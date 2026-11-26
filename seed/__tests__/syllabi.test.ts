// Checks seed/syllabi/labels.json (Task 1): right shape, one entry per PDF, valid dates and weights.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DateTime } from 'luxon';
import labelsJson from '../syllabi/labels.json';

const deliverable = z.strictObject({
  title: z.string().min(1),
  type: z.enum(['quiz', 'assignment', 'case_report', 'project', 'midterm', 'final']),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/).nullable(),
  weight_pct: z.number().gt(0).max(100),
});
const labelsSchema = z.array(z.strictObject({
  file: z.string().regex(/^[A-Z]{4}\d{3}_[A-Z0-9]+\.pdf$/),
  deliverables: z.array(deliverable).min(1),
}));

// Weights that don't add to 100 on purpose (see seed/syllabi/README.md).
const WEIGHT_EXCEPTIONS: Record<string, number> = { 'DSGN231_F25.pdf': 102, 'FNCE449_F24.pdf': 110 };

describe('seed/syllabi/labels.json', () => {
  const labels = labelsSchema.parse(labelsJson);
  const pdfs = readdirSync(join(__dirname, '..', 'syllabi')).filter((f) => f.endsWith('.pdf')).sort();

  it('has 10-20 outlines, and exactly one label entry per PDF', () => {
    expect(pdfs.length).toBeGreaterThanOrEqual(10);
    expect(pdfs.length).toBeLessThanOrEqual(20);
    expect(labels.map((l) => l.file).sort()).toEqual(pdfs);
  });

  it('has real calendar dates between 2024 and 2026', () => {
    for (const l of labels) {
      for (const d of l.deliverables) {
        if (d.due === null) continue;
        const t = DateTime.fromISO(d.due, { zone: 'utc' });
        expect(t.isValid, `${l.file} ${d.title}`).toBe(true);
        expect(t.year, `${l.file} ${d.title}`).toBeGreaterThanOrEqual(2024);
        expect(t.year, `${l.file} ${d.title}`).toBeLessThanOrEqual(2026);
      }
    }
  });

  it('has weights adding up to 100% (except the documented extra-credit / best-of cases)', () => {
    for (const l of labels) {
      const sum = l.deliverables.reduce((a, d) => a + d.weight_pct, 0);
      expect(sum, l.file).toBeCloseTo(WEIGHT_EXCEPTIONS[l.file] ?? 100, 6);
    }
  });

  it('includes harder cases: TBA/undated items and image-based tables', () => {
    expect(labels.some((l) => l.deliverables.some((d) => d.due === null))).toBe(true);
    expect(pdfs.filter((f) => f.startsWith('DSGN')).length).toBeGreaterThanOrEqual(1);
  });
});
