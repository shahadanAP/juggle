import { describe, expect, it } from 'vitest';
import { applyRoutine, gymBlocks, readRoutine, type Routine } from '../habits.js';
import { student } from './fixtures.js';

const routine: Routine = { gymPerWeek: 3, gymTime: 'morning', studyTime: 'evening', applicationsPerWeek: 2 };

describe('habits', () => {
  it('finds free gym hours around classes and shifts, spread across the week', () => {
    const blocks = gymBlocks(student(), 3, 'morning');
    expect(blocks.map((b) => b.day)).toHaveLength(3);
    // Mon–Wed mornings have class from 9, so the gym goes before it.
    for (const b of blocks) expect(b.end <= '09:00' || !['MON', 'TUE', 'WED'].includes(b.day), `${b.day} ${b.start}`).toBe(true);
  });

  it('skips a day with no free hour and uses another instead', () => {
    const blocks = gymBlocks(student(), 2, 'evening'); // Friday evening is a shift
    expect(blocks.map((b) => b.day)).not.toContain('FRI');
    expect(blocks).toHaveLength(2);
  });

  it('applies the study window, gym time and career goal without touching other data', () => {
    const before = student();
    const after = applyRoutine(before, routine);
    expect(after.profile.preferredStudyStart).toBe('12:00');
    expect(after.protectedBlocks.filter((p) => p.label === 'Gym')).toHaveLength(3);
    expect(after.protectedBlocks.map((p) => p.label)).toContain('Family time');
    expect(after.goals).toContainEqual(expect.objectContaining({ id: 'habit:apply', type: 'career', target: '2 a week' }));
    expect(before.protectedBlocks).toHaveLength(1);
  });

  it('applying twice replaces the earlier answers instead of stacking them', () => {
    const twice = applyRoutine(applyRoutine(student(), routine), { ...routine, gymPerWeek: 2 });
    expect(twice.protectedBlocks.filter((p) => p.label === 'Gym')).toHaveLength(2);
    expect(twice.goals.filter((g) => g.type === 'career')).toHaveLength(1);
  });

  it('removes career goals when not looking, and reads the answers back', () => {
    const none = applyRoutine(applyRoutine(student(), routine), { ...routine, applicationsPerWeek: 0 });
    expect(none.goals.some((g) => g.type === 'career')).toBe(false);
    expect(readRoutine(applyRoutine(student(), routine))).toEqual(routine);
  });
});
