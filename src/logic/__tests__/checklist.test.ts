import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types';
import { checklistFromText, checklistOf, checklistProgress, withChecklist } from '../checklist';

const TEXT = `Write a 1500-word report on a company of your choice.
- The report must be double-spaced, 12 pt font.
- Include a title page and a reference list in APA style.
Submit one PDF to the Dropbox by Friday.
Good luck and have fun with it!
Submit one PDF to the Dropbox by Friday.`;

describe('checklistFromText', () => {
  it('keeps the lines that ask for something, once each, and adds the standard checks', () => {
    const items = checklistFromText(TEXT);
    const texts = items.map((i) => i.text);
    expect(texts).toContain('The report must be double-spaced, 12 pt font');
    expect(texts).toContain('Include a title page and a reference list in APA style');
    expect(texts.filter((t) => t.startsWith('Submit one PDF'))).toHaveLength(1);
    expect(texts.some((t) => t.startsWith('Good luck'))).toBe(false);
    expect(texts).toContain('Check your name and student ID are on it');
    expect(items.every((i) => !i.done)).toBe(true);
  });

  it('still gives the standard checks for an empty description, and caps the list', () => {
    expect(checklistFromText('').map((i) => i.id)).toEqual(['c1', 'c2', 'c3']);
    const long = Array.from({ length: 40 }, (_, i) => `You must include item number ${i} in the file`).join('\n');
    expect(checklistFromText(long).length).toBeLessThanOrEqual(14);
  });
});

describe('saved checklists', () => {
  const input = { courses: [] } as unknown as PlannerInput;
  it('stores by assignment, leaves the others alone, and removes when emptied', () => {
    const a = withChecklist(input, 'd1', [{ id: 'c1', text: 'x', done: true }]);
    const b = withChecklist(a, 'd2', [{ id: 'c1', text: 'y', done: false }]);
    expect(checklistOf(b, 'd1')?.[0].text).toBe('x');
    expect(checklistProgress(checklistOf(b, 'd1')!)).toEqual({ done: 1, total: 1 });
    expect(checklistOf(withChecklist(b, 'd1', []), 'd1')).toBeUndefined();
    expect(checklistOf(withChecklist(b, 'd1', []), 'd2')).toBeDefined();
  });
});
