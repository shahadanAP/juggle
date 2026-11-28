// @vitest-environment node
// The eval numbers go into the blog, so the scoring itself is checked against William's labels.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ExtractedRoster, ExtractedSyllabus } from '../../../src/types/index.js';
import { scoreRoster, scoreSyllabus, type RosterLabelShift, type SyllabusLabelItem } from '../_eval/score.js';

const syllabusLabels = JSON.parse(
  readFileSync(new URL('../../../seed/syllabi/labels.json', import.meta.url), 'utf8'),
) as { file: string; deliverables: SyllabusLabelItem[] }[];
const rosterLabels = JSON.parse(
  readFileSync(new URL('../../../seed/rosters/labels.json', import.meta.url), 'utf8'),
) as { file: string; shifts: RosterLabelShift[] }[];

function extractionFrom(items: SyllabusLabelItem[]): ExtractedSyllabus {
  return {
    course_code: 'X',
    course_name: 'X',
    credits: 3,
    class_meetings: [],
    deliverables: items.map((d) => ({
      title: d.title,
      type: d.type as ExtractedSyllabus['deliverables'][number]['type'],
      due: d.due,
      weight_pct: d.weight_pct,
      confidence: 1,
    })),
    weights_sum_pct: 100,
    warnings: [],
  };
}

describe('scoreSyllabus', () => {
  it.each(syllabusLabels.map((l) => [l.file, l.deliverables] as const))('scores a perfect read of %s as 100%%', (_file, items) => {
    const s = scoreSyllabus(items, extractionFrom(items));
    expect(s).toMatchObject({ datedOk: s.dated, undatedOk: s.undated, extra: 0, misses: [] });
  });

  const items: SyllabusLabelItem[] = [
    { title: 'Assignment 1', type: 'assignment', due: '2024-09-28T05:59:00Z', weight_pct: 10 }, // date only (23:59)
    { title: 'Midterm', type: 'midterm', due: '2024-10-29T00:00:00Z', weight_pct: 30 }, // Oct 28, 18:00 stated
    { title: 'Final', type: 'final', due: null, weight_pct: 60 },
  ];

  it('counts a wrong day, a wrong stated time and a missing row as misses', () => {
    const read = extractionFrom(items);
    read.deliverables[0].due = '2024-09-29T05:59:00Z'; // a day late
    read.deliverables[1].due = '2024-10-28T23:00:00Z'; // right day, 17:00 instead of 18:00
    read.deliverables.pop(); // final missing
    const s = scoreSyllabus(items, read);
    expect(s).toMatchObject({ dated: 2, datedOk: 0, undated: 1, undatedOk: 0 });
    expect(s.misses).toHaveLength(2);
  });

  it('ignores the time when the outline gave only a date, and matches renamed rows by type + date', () => {
    const read = extractionFrom(items);
    read.deliverables[0] = { ...read.deliverables[0], title: 'A1 (Python basics)', due: '2024-09-27T23:00:00Z' }; // 17:00 same day
    expect(scoreSyllabus(items, read)).toMatchObject({ datedOk: 2, undatedOk: 1, extra: 0 });
  });

  it('reports rows that match no label as extra', () => {
    const read = extractionFrom(items);
    read.deliverables.push({ title: 'Bonus', type: 'quiz', due: '2024-11-01T05:59:00Z', weight_pct: 2, confidence: 1 });
    expect(scoreSyllabus(items, read).extra).toBe(1);
  });
});

describe('scoreRoster', () => {
  it.each(rosterLabels.map((l) => [l.file, l.shifts] as const))('scores a perfect read of %s as all correct', (_file, shifts) => {
    const read: ExtractedRoster = { shifts: shifts.map((s) => ({ ...s, confidence: 1 })), warnings: [] };
    expect(scoreRoster(shifts, read)).toEqual({ ok: shifts.length, missed: [], extra: [] });
  });

  it('needs an exact date, start and end, and reports extra shifts', () => {
    const label = [{ date: '2026-10-19', start: '17:00', end: '21:00' }];
    const read: ExtractedRoster = {
      shifts: [
        { date: '2026-10-19', start: '17:00', end: '21:30', confidence: 1 },
        { date: '2026-10-20', start: '09:00', end: '13:00', confidence: 1 },
      ],
      warnings: [],
    };
    expect(scoreRoster(label, read)).toEqual({
      ok: 0,
      missed: ['2026-10-19 17:00-21:00'],
      extra: ['2026-10-19 17:00-21:30', '2026-10-20 09:00-13:00'],
    });
  });
});
