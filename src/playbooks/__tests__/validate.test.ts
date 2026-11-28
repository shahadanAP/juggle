import { describe, expect, it } from 'vitest';
import { validateInput, workCapMessages } from '..';
import type { Goal, ShiftPattern } from '../../types/index.js';
import { baseInput, course, deliverable, week } from './fixture.js';

const goal = (id: string, target: string): Goal => ({ id, type: 'career', title: id, target, priority: 1, endDate: '2026-11-30' });
const shift = (over: Partial<ShiftPattern>): ShiftPattern => ({ day: 'WED', start: '17:00', end: '21:00', jobLabel: 'Cafe', offCampus: true, ...over });

describe('validateInput', () => {
  it('returns no issues for a clean input', () => {
    const input = baseInput({
      goals: [goal('g1', '10 applications')],
      courses: [course({ id: 'c1', deliverables: [deliverable({ id: 'd1', weightPct: 40 }), deliverable({ id: 'd2', weightPct: 60 - 20 }), deliverable({ id: 'd3', weightPct: 20 })] })],
    });
    expect(validateInput(input)).toEqual([]);
  });

  it('flags goal targets without a number and more than 4 goals', () => {
    const goals = [goal('a', '10 applications'), goal('b', 'good grades'), goal('c', '1'), goal('d', '2'), goal('e', '3')];
    const issues = validateInput(baseInput({ goals }));
    expect(issues).toContainEqual({ field: 'goals', severity: 'error', message: 'Pick up to 4 goals. Fewer goals make better plans.' });
    expect(issues).toContainEqual({ field: 'goals[1].target', severity: 'error', message: "Add a number so Juggle can track it, e.g. '10 applications'." });
  });

  it('flags weights that do not total 100% and items over 45%', () => {
    const c = course({
      id: 'c1',
      deliverables: [deliverable({ id: 'd1', weightPct: 25 }), deliverable({ id: 'd2', type: 'final', title: 'Final', weightPct: 60 })],
    });
    const issues = validateInput(baseInput({ courses: [c] }));
    expect(issues).toContainEqual({ field: 'courses[0].deliverables', severity: 'warning', message: 'FNCE 341 weights add up to 85%. Check the syllabus.' });
    expect(issues).toContainEqual({ field: 'courses[0].deliverables[1].weightPct', severity: 'warning', message: 'A 60% final is unusual. Check the weight.' });
  });

  it('flags TBA items, items outside the semester and group projects without a share', () => {
    const c = course({
      id: 'c1',
      deliverables: [
        deliverable({ id: 'd1', title: 'Final', type: 'final', weightPct: 40, due: null, status: 'TBA' }),
        deliverable({ id: 'd2', title: 'Quiz 1', weightPct: 20, due: '2026-12-20T18:00:00Z' }),
        deliverable({ id: 'd3', title: 'Group project', type: 'project', weightPct: 40 }),
      ],
    });
    const issues = validateInput(baseInput({ courses: [c] }));
    expect(issues).toContainEqual({ field: 'courses[0].deliverables[0].due', severity: 'info', message: 'Final date TBA. Update it when the exam schedule is out.' });
    expect(issues).toContainEqual({
      field: 'courses[0].deliverables[1].due',
      severity: 'warning',
      message: 'FNCE 341 Quiz 1 is due Dec 20, outside the semester (Sep 7 – Dec 11).',
    });
    expect(issues).toContainEqual({ field: 'courses[0].deliverables[2].userSharePct', severity: 'info', message: 'Set your share of this group project (default 50%).' });
  });

  it('flags shifts that overlap a class, protected time or another shift', () => {
    const c = course({ id: 'c1', code: 'ACCT 217', classMeetings: [{ day: 'WED', start: '18:00', end: '19:15' }], deliverables: [] });
    const input = baseInput({
      courses: [c],
      shiftPatterns: [shift({}), shift({ jobLabel: 'Library', start: '20:00', end: '22:00', offCampus: false }), shift({ day: 'SUN', start: '16:00', end: '20:00' })],
      protectedBlocks: [{ id: 'p1', label: 'Sunday family time', day: 'SUN', start: '17:00', end: '21:00' }],
    });
    const issues = validateInput(input);
    expect(issues).toContainEqual({ field: 'shiftPatterns[0]', severity: 'warning', message: 'Your Wed Cafe shift overlaps ACCT 217. Which is right?' });
    expect(issues).toContainEqual({ field: 'shiftPatterns[2]', severity: 'warning', message: 'Your Sun Cafe shift overlaps Sunday family time. Which is right?' });
    expect(issues).toContainEqual({
      field: 'shiftPatterns[1]',
      severity: 'warning',
      message: 'Your Library shift (Wed 20:00–22:00) overlaps your Cafe shift (Wed 17:00–21:00). Which is right?',
    });
  });

  it('handles overnight shifts that cross midnight', () => {
    const input = baseInput({ shiftPatterns: [shift({ day: 'FRI', start: '22:00', end: '02:00' }), shift({ day: 'SAT', start: '01:00', end: '05:00', jobLabel: 'Bar' })] });
    expect(validateInput(input).filter((i) => i.field === 'shiftPatterns[1]')).toHaveLength(1);
  });

  it('flags under 6 hours of sleep', () => {
    const input = baseInput();
    input.profile = { ...input.profile, sleepStart: '01:00', sleepEnd: '06:30' };
    expect(validateInput(input)).toContainEqual({
      field: 'profile.sleepStart',
      severity: 'warning',
      message: "That's under 6 hours of sleep. Juggle plans around it, but it's tight.",
    });
  });

  it('flags a usual week over 24 h off-campus when the intl cap is on', () => {
    const shifts = [shift({ day: 'MON', start: '09:00', end: '17:00' }), shift({ day: 'TUE', start: '09:00', end: '17:00' }), shift({ day: 'SAT', start: '08:00', end: '18:00' })];
    const input = baseInput({ shiftPatterns: shifts });
    expect(validateInput(input).some((i) => i.field === 'shiftPatterns')).toBe(false);
    input.profile = { ...input.profile, intlWorkCap: true };
    expect(validateInput(input)).toContainEqual({
      field: 'shiftPatterns',
      severity: 'warning',
      message: 'Your usual week is 26 h off-campus. The limit during classes is 24 h.',
    });
  });
});

describe('workCapMessages', () => {
  it('returns [] when no week is over', () => {
    expect(workCapMessages([week({ weekStart: '2026-10-19' })])).toEqual([]);
  });

  it('writes one message per week over the cap, ending with the IRCC page', () => {
    const msgs = workCapMessages([
      week({ weekStart: '2026-10-12', weekNumber: 7 }),
      week({ weekStart: '2026-10-19', weekNumber: 8, offCampusH: 26, overWorkCap: true }),
    ]);
    expect(msgs).toEqual([
      "Week 8 (Oct 19): 26 h of off-campus work. That's over the 24 h weekly limit for international students during classes. " +
        'Planning aid only, not legal advice. https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html',
    ]);
  });
});
