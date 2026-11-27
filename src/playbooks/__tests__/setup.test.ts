import { describe, expect, it } from 'vitest';
import { applyPlaybooks, defaultProfile, emptyPlannerInput, goalTemplates } from '..';
import type { ApplicationTask, Goal } from '../../types/index.js';
import { baseInput, edm } from './fixture.js';

const careerGoal: Goal = {
  id: 'g1',
  type: 'career',
  title: '10 internship applications by Nov 30',
  target: '10 applications',
  priority: 1,
  endDate: '2026-11-30',
};

const ownApp = (id: string): ApplicationTask => ({
  id,
  company: 'ATB',
  role: 'Analyst',
  deadline: '2026-11-15T06:59:00Z',
  hours: 3,
  stage: 'researching',
  source: 'manual',
});

describe('goalTemplates', () => {
  it('has the four required templates, each with a number and a description', () => {
    const t = goalTemplates();
    expect(t.map((g) => g.title)).toEqual(
      expect.arrayContaining(['10 internship applications by Nov 30', '3.7+ GPA this term', '12–15 work hours a week', 'Sunday family time']),
    );
    expect(new Set(t.map((g) => g.type))).toEqual(new Set(['career', 'academic', 'work', 'personal']));
    for (const g of t) {
      expect(g.target).toMatch(/\d/);
      expect(g.description.length).toBeGreaterThan(20);
    }
  });
});

describe('defaultProfile and emptyPlannerInput', () => {
  it('uses the documented defaults', () => {
    expect(defaultProfile()).toEqual({
      timezone: 'America/Edmonton',
      sleepStart: '23:00',
      sleepEnd: '07:00',
      livingTimeH: 21,
      socialReserveH: 7,
      commuteH: 5,
      slack: 0.1,
      maxFlexHoursPerDay: 6,
      intlWorkCap: false,
      preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00',
      notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
    });
  });

  it('returns empty arrays, empty pace and the default profile', () => {
    const term = { start: '2026-09-07', end: '2026-12-11', breakWeeks: ['2026-11-09'] };
    const input = emptyPlannerInput(term);
    expect(input.semesterStart).toBe('2026-09-07');
    expect(input.breakWeeks).toEqual(['2026-11-09']);
    expect(input.breakWeeks).not.toBe(term.breakWeeks);
    expect(input.pace).toEqual({});
    for (const k of ['goals', 'courses', 'shiftPatterns', 'shifts', 'protectedBlocks', 'applications', 'oneOffEvents', 'checkins', 'weeklyReviews', 'grades'] as const) {
      expect(input[k]).toEqual([]);
    }
    expect(input.profile).toEqual(defaultProfile());
  });
});

describe('applyPlaybooks', () => {
  it('adds placeholders up to the goal number, spread evenly to the end date', () => {
    const out = applyPlaybooks(baseInput({ goals: [careerGoal] }), '2026-11-20');
    expect(out.applications).toHaveLength(10);
    const first = out.applications[0];
    expect(first).toMatchObject({ id: 'playbook:g1:1', company: 'TBD', role: 'Application 1 of 10', hours: 2.5, stage: 'researching', source: 'playbook' });
    expect(out.applications[9].id).toBe('playbook:g1:10');
    // Deadlines run Nov 21 … Nov 30 (the goal's end date), 11:59 pm Edmonton time.
    expect(out.applications[0].deadline).toBe(edm('2026-11-21T23:59'));
    expect(out.applications[9].deadline).toBe(edm('2026-11-30T23:59'));
    const deadlines = out.applications.map((a) => a.deadline);
    expect([...deadlines].sort()).toEqual(deadlines);
  });

  it("never changes or removes the student's own applications and counts them", () => {
    const own = [ownApp('a1'), ownApp('a2'), ownApp('a3')];
    const input = baseInput({ goals: [careerGoal], applications: own });
    const out = applyPlaybooks(input, '2026-11-20');
    expect(out.applications.slice(0, 3)).toEqual(own);
    expect(out.applications).toHaveLength(10);
    expect(out.applications[3]).toMatchObject({ id: 'playbook:g1:4', role: 'Application 4 of 10' });
    expect(input.applications).toHaveLength(3); // input not mutated
  });

  it('is idempotent', () => {
    const once = applyPlaybooks(baseInput({ goals: [careerGoal], applications: [ownApp('a1')] }), '2026-11-20');
    const twice = applyPlaybooks(once, '2026-11-20');
    expect(twice).toEqual(once);
  });

  it('keeps a placeholder the student moved on the board', () => {
    const once = applyPlaybooks(baseInput({ goals: [careerGoal] }), '2026-11-20');
    once.applications[1] = { ...once.applications[1], stage: 'applied', company: 'Suncor' };
    const again = applyPlaybooks(once, '2026-11-20');
    expect(again.applications).toHaveLength(10);
    expect(again.applications.find((a) => a.id === 'playbook:g1:2')).toMatchObject({ company: 'Suncor', stage: 'applied' });
    expect(new Set(again.applications.map((a) => a.id)).size).toBe(10);
  });

  it('removes untouched placeholders when own applications reach the target', () => {
    const once = applyPlaybooks(baseInput({ goals: [{ ...careerGoal, target: '2 applications' }] }), '2026-11-20');
    expect(once.applications).toHaveLength(2);
    const full = applyPlaybooks({ ...once, applications: [ownApp('a1'), ownApp('a2'), ...once.applications] }, '2026-11-20');
    expect(full.applications.map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('ignores goals that are not career goals or have no number', () => {
    const goals: Goal[] = [
      { ...careerGoal, id: 'g2', target: 'lots of applications' },
      { ...careerGoal, id: 'g3', type: 'academic', target: '3.7 GPA' },
    ];
    expect(applyPlaybooks(baseInput({ goals }), '2026-11-20').applications).toEqual([]);
  });
});
