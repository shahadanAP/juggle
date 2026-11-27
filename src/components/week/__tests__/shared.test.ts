import { describe, expect, it } from 'vitest';
import { EXAM_SITTING_MIN } from '../../../logic/exams';
import { pastStyle } from '../category';
import { examSittings, examSittingsOn } from '../exams';
import { itemLabel, withoutCode } from '../itemStyle';
import type { WeekItem } from '../weekModel';
import { BLOCK_FRI, BLOCK_THU, testInput } from './weekFixture';

describe('shared week helpers', () => {
  it('styles past classes as light indigo and fades everything else', () => {
    expect(pastStyle('class')).toEqual({ block: 'bg-brand-200 text-brand-900 border-l-load-class', solid: 'bg-brand-200', fade: '' });
    expect(pastStyle('study').fade).toBe('opacity-60');
    expect(pastStyle('work').block).toContain('bg-load-work-soft');
  });

  it('turns scheduled midterms and finals into sittings, and nothing else', () => {
    const input = testInput();
    const c = input.courses[0];
    c.deliverables = [
      { id: 'm', courseId: c.id, title: 'Midterm', type: 'midterm', due: '2026-10-22T19:00:00Z', weightPct: 30, status: 'scheduled' },
      { id: 'f', courseId: c.id, title: 'Final exam', type: 'final', due: '2026-12-10T16:00:00Z', weightPct: 40, status: 'scheduled' },
      { id: 'q', courseId: c.id, title: 'Quiz', type: 'quiz', due: '2026-10-20T19:00:00Z', weightPct: 5, status: 'scheduled' },
      { id: 'd', courseId: c.id, title: 'Old midterm', type: 'midterm', due: '2026-10-01T19:00:00Z', weightPct: 5, status: 'done' },
    ];
    const all = examSittings(input);
    expect(all.map((s) => s.id)).toEqual(['exam:m', 'exam:f']);
    expect(all[0]).toMatchObject({ dueKey: 'd:m', code: c.code, title: 'Midterm', start: '2026-10-22T19:00:00Z' });
    expect(Date.parse(all[0].end) - Date.parse(all[0].start)).toBe(EXAM_SITTING_MIN * 60_000);
    expect(examSittingsOn(input, '2026-10-22').map((s) => s.id)).toEqual(['exam:m']);
    expect(examSittingsOn(input, '2026-10-23')).toEqual([]);
  });

  it('names items with a small course code and a short title', () => {
    const input = testInput();
    const c = input.courses[0];
    const block = (b: typeof BLOCK_THU): WeekItem => ({ kind: 'block', id: `block:${b.id}`, start: b.start, end: b.end, title: b.title, block: b });
    const cls: WeekItem = { kind: 'class', id: `class:${c.id}:0`, start: BLOCK_THU.start, end: BLOCK_THU.end, title: c.code, detail: c.name };
    expect(itemLabel(cls, input.courses)).toEqual({ code: c.code, title: c.name });
    expect(itemLabel(block(BLOCK_THU), input.courses)).toEqual({ code: 'FNCE 341', title: 'Midterm prep' });
    expect(itemLabel(block(BLOCK_FRI), input.courses)).toEqual({ title: BLOCK_FRI.title }); // an application: no course
    expect(withoutCode('FNCE 341: case report', 'FNCE 341')).toBe('Case report');
    expect(withoutCode('Recruiting time', 'FNCE 341')).toBe('Recruiting time');
  });
});
