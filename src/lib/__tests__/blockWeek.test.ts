import { describe, expect, it } from 'vitest';
import { buildWorkItems } from '../../logic/demand';
import { weeklyCapacity } from '../../logic/capacity';
import { classesInWeek } from '../../logic/classes';
import { occursInWeek } from '../../logic/time';
import type { Course, PlannerInput, UserState, Weekday } from '../../types';
import { priyaPreviewInput } from '../__preview__/fixture';
import { withBlockWeekPlan } from '../appState';
import { buildPlanSchedule } from '../engine';
import { classDatesLabel, withBlockWeekCourse, withBlockWeeks } from '../blockWeek';

const FALL = { start: '2026-08-31', end: '2026-12-18' };
const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];

/** GERM 357 as its outline reads: all day, every weekday, graded work due right after Block Week. */
function germ(): Course {
  return {
    id: 'course:germ-357',
    code: 'GERM 357',
    name: 'Topics in Film',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: WEEKDAYS.map((day) => ({ day, start: '09:00', end: '17:00' })),
    deliverables: [
      { id: 'g:1', courseId: 'course:germ-357', title: 'Test', type: 'quiz', due: '2026-08-28T22:00:00Z', weightPct: 30, status: 'scheduled' },
      { id: 'g:2', courseId: 'course:germ-357', title: 'Report', type: 'assignment', due: '2026-09-05T05:59:00Z', weightPct: 30, status: 'scheduled' },
    ],
  };
}

function withGerm(input: PlannerInput): PlannerInput {
  return { ...input, semesterStart: FALL.start, semesterEnd: FALL.end, courses: [...input.courses, germ()] };
}

describe('Block Week', () => {
  it('holds an all-day, every-weekday course to the term’s Block Week', () => {
    const held = withBlockWeekCourse(germ(), FALL);
    expect(held.classMeetings).toHaveLength(5);
    for (const s of held.classMeetings) expect(s).toMatchObject({ from: '2026-08-24', until: '2026-08-28', start: '09:00', end: '17:00' });
    expect(withBlockWeekCourse(germ(), { start: '2027-01-11', end: '2027-04-27' }).classMeetings[0]).toMatchObject({ from: '2027-01-04', until: '2027-01-08' });
  });

  it('leaves term-long courses, placements and dated outlines alone (same object)', () => {
    const normal: Course = { ...germ(), classMeetings: [{ day: 'TUE', start: '09:30', end: '10:45' }, { day: 'THU', start: '09:30', end: '10:45' }] };
    expect(withBlockWeekCourse(normal, FALL)).toBe(normal);
    // Full days all term with work due through November: a placement, not Block Week.
    const placement: Course = { ...germ(), deliverables: [{ ...germ().deliverables[0], due: '2026-11-20T22:00:00Z' }] };
    expect(withBlockWeekCourse(placement, FALL)).toBe(placement);
    // The outline already gave its own dates: those win.
    const dated: Course = { ...germ(), classMeetings: germ().classMeetings.map((s) => ({ ...s, from: '2026-08-25', until: '2026-08-29' })) };
    expect(withBlockWeekCourse(dated, FALL)).toBe(dated);
    // Outside a known term there is no Block Week to hold it to.
    expect(withBlockWeekCourse(germ(), { start: '2030-01-07', end: '2030-04-30' })).toEqual(germ());
    const input = priyaPreviewInput();
    expect(withBlockWeeks(input)).toBe(input);
  });

  it('meets only on the days in its range', () => {
    const slot = { day: 'MON' as const, start: '09:00', end: '17:00', from: '2026-08-24', until: '2026-08-28' };
    expect(occursInWeek(slot, 0, '2026-08-24')).toBe(true);
    expect(occursInWeek(slot, 1, '2026-08-31')).toBe(false);
    expect(occursInWeek({ ...slot, from: undefined, until: undefined }, 1, '2026-08-31')).toBe(true);
    expect(classDatesLabel(slot)).toBe('Aug 24 – 28');
    expect(classDatesLabel({ ...slot, until: '2026-09-02' })).toBe('Aug 24 – Sep 2');
    expect(classDatesLabel({ day: 'MON', start: '09:00', end: '10:00' })).toBeNull();
  });

  it('frees the term: no Block Week classes in term weeks, and their hours come back as free time', () => {
    const phantom = withGerm(priyaPreviewInput());
    const fixed = withBlockWeeks(phantom);
    const termWeek = '2026-10-05';
    const germClasses = (input: PlannerInput) => classesInWeek(input, termWeek).filter((o) => o.course.id === 'course:germ-357');
    expect(germClasses(phantom)).toHaveLength(5);
    expect(germClasses(fixed)).toHaveLength(0);
    // The 40 phantom hours of class come back as free time in every term week...
    expect(weeklyCapacity(fixed, termWeek) - weeklyCapacity(phantom, termWeek)).toBeGreaterThan(30);
  });

  it('plans no weekly study for the course once its week is over', () => {
    const work = buildWorkItems(withBlockWeeks(withGerm(priyaPreviewInput())));
    // Its report is due in the first week of term; after that, nothing.
    expect(work.filter((w) => w.taskId.startsWith('upkeep:course:germ-357')).map((w) => w.taskId)).toEqual(['upkeep:course:germ-357:2026-08-31']);
    expect(work.some((w) => w.taskId.startsWith('upkeep:'))).toBe(true);
  });

  it('fixes a plan saved before Block Week was understood, re-placing its future study', () => {
    const input = withGerm(priyaPreviewInput());
    const now = '2026-09-28T15:00:00Z';
    const state: UserState = { tier: 'free', upgradeIntentAt: null, input, schedule: buildPlanSchedule(input, { from: now }), lastRebalance: null };
    const fixed = withBlockWeekPlan(state, now);
    expect(fixed).not.toBeNull();
    expect(fixed!.input.courses.find((c) => c.code === 'GERM 357')!.classMeetings.every((s) => s.until === '2026-08-28')).toBe(true);
    // Study moves into the weekday daytime the phantom classes used to block.
    const daytime = (s: UserState) =>
      s.schedule!.blocks.filter((b) => {
        const local = new Date(Date.parse(b.start) - 6 * 3_600_000);
        const day = local.getUTCDay();
        const hour = local.getUTCHours();
        // Regular class weeks only (the Nov 9 term break has no classes either way).
        return day >= 1 && day <= 5 && hour >= 9 && hour < 17 && b.start >= '2026-09-28' && b.start < '2026-11-07';
      }).length;
    expect(daytime(state)).toBe(0);
    expect(daytime(fixed!)).toBeGreaterThan(0);
    const unplacedH = (s: UserState) => s.schedule!.unplaced.reduce((sum, u) => sum + u.hours, 0);
    expect(unplacedH(fixed!)).toBeLessThanOrEqual(unplacedH(state));
    // Already fixed: nothing to do.
    expect(withBlockWeekPlan(fixed!, now)).toBeNull();
  });
});
