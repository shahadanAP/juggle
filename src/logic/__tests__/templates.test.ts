import { describe, expect, it } from 'vitest';
import { readRoutine } from '../habits';
import { applySetup, setupOf, STUDY_TEMPLATES, templateFor } from '../templates';
import { student } from './fixtures';

describe('study templates', () => {
  it('sets only the study hours and the longest day', () => {
    const input = student();
    const night = STUDY_TEMPLATES.find((t) => t.id === 'night')!;
    const next = applySetup(input, setupOf(night));
    expect(next.profile.maxFlexHoursPerDay).toBe(5);
    expect(readRoutine(next).studyTime).toBe('evening');
    expect(next.courses).toEqual(input.courses);
    expect(next.shiftPatterns).toEqual(input.shiftPatterns);
    expect(next.protectedBlocks).toEqual(input.protectedBlocks);
    expect(next.profile.sleepStart).toBe(input.profile.sleepStart);
  });
  it('knows which template a setup still is, and that fine-tuning leaves them', () => {
    const steady = STUDY_TEMPLATES[0];
    expect(templateFor(setupOf(steady))?.id).toBe('steady');
    expect(templateFor({ ...setupOf(steady), maxHoursPerDay: 6 })).toBeUndefined();
  });
  it('has distinct templates', () => {
    expect(new Set(STUDY_TEMPLATES.map((t) => t.id)).size).toBe(STUDY_TEMPLATES.length);
    expect(new Set(STUDY_TEMPLATES.map((t) => `${t.method}${t.studyTime}${t.maxHoursPerDay}`)).size).toBe(STUDY_TEMPLATES.length);
  });
});
