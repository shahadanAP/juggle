import { describe, expect, it } from 'vitest';
import type { ApplicationTask, PlannerInput, WeekLoad } from '../../types/index.js';
import { buildWorkItems, prepHours, rampDays, upkeepHours, weightFactor } from '../demand.js';
import { computeWeeklyLoad, weeklyCapacity } from '../index.js';
import { course, deliverable, shift, student } from './fixtures.js';

const NORMAL_WEEK = '2026-09-14'; // week 3

function weekOf(input: PlannerInput, weekStart: string): WeekLoad {
  const found = computeWeeklyLoad(input).find((w) => w.weekStart === weekStart);
  if (!found) throw new Error(`no week ${weekStart}`);
  return found;
}

const itemFor = (input: PlannerInput, taskId: string) => buildWorkItems(input).find((i) => i.taskId === taskId);
const sum = (days: { hours: number }[]) => days.reduce((a, d) => a + d.hours, 0);

/** A student with no classes, work or protected time, so one thing can be measured at a time. */
const bare = (over: Partial<PlannerInput> = {}) =>
  student({ courses: [], shiftPatterns: [], protectedBlocks: [], ...over });

const application = (over: Partial<ApplicationTask> = {}): ApplicationTask => ({
  id: 'a1',
  company: 'ATB',
  role: 'Intern',
  deadline: '2026-10-30T18:00:00Z',
  hours: 2.8,
  stage: 'researching',
  ...over,
});

describe('weeklyCapacity', () => {
  it('reproduces the PRD example: 40.5 h', () => {
    expect(weeklyCapacity(student(), NORMAL_WEEK)).toBe(40.5);
  });

  it('accepts any date in the week', () => {
    expect(weeklyCapacity(student(), '2026-09-20')).toBe(40.5);
  });

  it('handles sleep that starts after midnight', () => {
    const input = student();
    input.profile.sleepStart = '00:30';
    input.profile.sleepEnd = '08:30';
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBe(40.5);
  });

  it('has no classes in a break week', () => {
    expect(weeklyCapacity(student(), '2026-11-09')).toBeCloseTo(40.5 + 13 * 0.9, 6);
  });

  it('counts biweekly classes, shifts and protected time in odd weeks only', () => {
    const slot = { day: 'THU', start: '15:00', end: '17:00', recurrence: 'biweekly' } as const;
    const inputs = [
      bare({ courses: [course({ classMeetings: [slot] })] }),
      bare({ shiftPatterns: [{ ...slot, jobLabel: 'Lab', offCampus: false }] }),
      bare({ protectedBlocks: [{ ...slot, id: 'p', label: 'Club' }] }),
    ];
    for (const input of inputs) {
      const free = weeklyCapacity(bare(), NORMAL_WEEK);
      expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(free - 1.8, 6); // week 3
      expect(weeklyCapacity(input, '2026-09-21')).toBeCloseTo(free, 6); // week 4
    }
  });

  it('replaces the usual shifts with the confirmed roster for that week only', () => {
    const input = student({ shifts: [shift('2026-09-15T22:00:00Z', '2026-09-16T03:00:00Z')] }); // 5 h
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(40.5 + 10 * 0.9, 6);
    expect(weeklyCapacity(input, '2026-09-21')).toBe(40.5);
  });

  it('adds an unconfirmed shift on top of the usual week', () => {
    const input = student({
      shifts: [shift('2026-09-15T22:00:00Z', '2026-09-16T03:00:00Z', { confirmed: false })],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(40.5 - 5 * 0.9, 6);
    expect(weekOf(input, NORMAL_WEEK)).toMatchObject({ confidence: 'estimated', offCampusH: 20 });
  });

  it('blocks only onCallPct of an on-call shift', () => {
    const input = bare({
      shiftPatterns: [{ day: 'SUN', start: '12:00', end: '16:00', jobLabel: 'Library', offCampus: false, onCallPct: 50 }],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(weeklyCapacity(bare(), NORMAL_WEEK) - 2 * 0.9, 6);
  });

  it('subtracts only the part of a one-off event inside the week', () => {
    // Sun Sep 20 22:00 to Mon Sep 21 02:00 local
    const input = student({
      oneOffEvents: [{ id: 'e', title: 'Trip', start: '2026-09-21T04:00:00Z', end: '2026-09-21T08:00:00Z' }],
    });
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBeCloseTo(40.5 - 2 * 0.9, 6);
    expect(weeklyCapacity(input, '2026-09-21')).toBeCloseTo(40.5 - 2 * 0.9, 6);
  });

  it('never goes below zero', () => {
    const input = student();
    input.profile.livingTimeH = 200;
    expect(weeklyCapacity(input, NORMAL_WEEK)).toBe(0);
  });
});

// Real clock changes that every version of the time-zone data agrees on.
describe.each([
  { name: 'spring forward (Sun Mar 8 2026)', week: '2026-03-02', start: '2026-03-08T07:00:00Z', end: '2026-03-08T14:00:00Z', night: 7 },
  { name: 'fall back (Sun Nov 2 2025)', week: '2025-10-27', start: '2025-11-02T06:00:00Z', end: '2025-11-02T15:00:00Z', night: 9 },
])('clock change: $name', ({ week, start, end, night }) => {
  const term = { semesterStart: week, semesterEnd: '2026-12-18', breakWeeks: [] };

  it('keeps repeating time the same length', () => {
    expect(weeklyCapacity(student(term), week)).toBe(40.5);
  });

  it(`counts a midnight to 8 am shift as the real ${night} hours`, () => {
    const input = student({ ...term, shifts: [shift(start, end)] });
    expect(weekOf(input, week).offCampusH).toBe(night);
    expect(weeklyCapacity(input, week)).toBeCloseTo(40.5 + (15 - night) * 0.9, 6);
  });
});

describe('week of Nov 1 2026', () => {
  it('keeps capacity and week starts steady whichever time-zone data is installed', () => {
    expect(weeklyCapacity(student(), '2026-10-26')).toBe(40.5);
    expect(weeklyCapacity(student(), '2026-11-02')).toBe(40.5);
    expect(computeWeeklyLoad(student()).slice(8, 10).map((w) => w.weekStart)).toEqual(['2026-10-26', '2026-11-02']);
  });
});

describe('demand', () => {
  it('upkeep for a 3-credit normal course with a B target is 1.65 h', () => {
    expect(upkeepHours(student(), course(), NORMAL_WEEK)).toBeCloseTo(1.65, 10);
  });

  it('upkeep is 30% in a break week and follows pace', () => {
    expect(upkeepHours(student(), course(), '2026-11-09')).toBeCloseTo(0.495, 10);
    expect(upkeepHours(student({ pace: { upkeep: 1.2 } }), course(), NORMAL_WEEK)).toBeCloseTo(1.98, 10);
  });

  it('weight factor: 30% → 2.0, 40% → 2.67, 60% → 3.0, never under 0.5', () => {
    expect(weightFactor(30)).toBe(2);
    expect(weightFactor(40)).toBeCloseTo(2.67, 2);
    expect(weightFactor(60)).toBe(3);
    expect(weightFactor(2)).toBe(0.5);
  });

  it('the PRD reference course needs about 25.3 h of prep', () => {
    const c = course();
    const items = [
      deliverable({ id: 'mid', type: 'midterm', weightPct: 30 }),
      deliverable({ id: 'fin', type: 'final', weightPct: 40 }),
      deliverable({ id: 'case', type: 'case_report', weightPct: 15 }),
    ];
    expect(items.reduce((a, d) => a + prepHours(student(), c, d), 0)).toBeCloseTo(25.33, 2);
  });

  it('applies difficulty, target, pace and group share', () => {
    const hard = course({ difficulty: 'hard', targetBand: 'A' });
    const d = deliverable({ type: 'project', weightPct: 30, userSharePct: 25 });
    expect(prepHours(student({ pace: { project: 1.5 } }), hard, d)).toBeCloseTo(6 * 2 * 1.3 * 1.2 * 1.5 * 0.25, 10);
  });

  it('ramps up linearly: about 73% of a 14-day window falls in the last 7 days', () => {
    const days = rampDays('2026-10-28', 14, 8);
    expect(days).toHaveLength(14);
    expect(days[0].date).toBe('2026-10-14');
    expect(days[13].date).toBe('2026-10-27');
    expect(sum(days)).toBeCloseTo(8, 10);
    expect(sum(days.slice(7)) / 8).toBeCloseTo(0.733, 3);
  });

  it('moves hours from before the term onto the first day', () => {
    const input = bare({ courses: [course({ deliverables: [deliverable({ due: '2026-09-04T18:00:00Z' })] })] });
    const item = itemFor(input, 'prep:d1')!;
    expect(item.days.every((d) => d.date >= '2026-08-31')).toBe(true);
    expect(sum(item.days)).toBeCloseTo(item.hours, 10);
  });

  it('never loses hours for work dated after the term', () => {
    const input = bare({ courses: [course({ deliverables: [deliverable({ due: '2027-01-15T18:00:00Z' })] })] });
    const total = computeWeeklyLoad(input).reduce((a, w) => a + w.demandH, 0);
    expect(total).toBeCloseTo(sum(buildWorkItems(input)), 4);
  });

  it('plans a TBA exam for the end of term and labels it', () => {
    const tba = deliverable({ due: null, status: 'TBA', type: 'final' });
    const item = itemFor(bare({ courses: [course({ deliverables: [tba] })] }), 'prep:d1')!;
    expect(item.dueDate).toBe('2026-12-18');
    expect(item.label).toBe('FNCE 341 Midterm (TBA)');
  });

  it('skips finished items and items with no date', () => {
    const input = bare({
      courses: [course({ deliverables: [deliverable({ status: 'done' }), deliverable({ id: 'd2', due: null })] })],
    });
    expect(buildWorkItems(input).filter((i) => i.kind === 'prep')).toEqual([]);
  });

  it('plans a rolling item without a date', () => {
    const rolling = deliverable({ due: null, softDeadline: true });
    const item = itemFor(bare({ courses: [course({ deliverables: [rolling] })] }), 'prep:d1')!;
    expect(item.dueDate).toBe('2026-09-21');
  });

  it('spreads an application evenly over the 7 days before its deadline', () => {
    const item = itemFor(bare({ applications: [application()], pace: { application: 1.5 } }), 'app:a1')!;
    expect(item.days).toHaveLength(7);
    expect(item.days[0].date).toBe('2026-10-23');
    expect(item.days[6].date).toBe('2026-10-29');
    for (const d of item.days) expect(d.hours).toBeCloseTo(0.6, 10);
  });

  it('uses the local date of a late-evening deadline', () => {
    const item = itemFor(bare({ applications: [application({ deadline: '2026-10-31T05:59:00Z' })] }), 'app:a1')!;
    expect(item.dueDate).toBe('2026-10-30');
  });

  it('skips applications that are already sent or closed', () => {
    const input = bare({
      applications: [
        application({ id: 'a', stage: 'applied' }),
        application({ id: 'b', stage: 'offer' }),
        application({ id: 'c', stage: 'rejected' }),
        application({ id: 'd', stage: 'interview', submittedAt: '2026-10-01T18:00:00Z' }),
      ],
    });
    expect(buildWorkItems(input)).toEqual([]);
  });

  it('adds 3 h of recruiting time a week until the career goal ends', () => {
    const goal = { id: 'g', type: 'career', title: 'Apply', target: '10', priority: 1, endDate: '2026-09-15' } as const;
    const buffers = buildWorkItems(bare({ goals: [goal] }));
    expect(buffers.map((b) => b.taskId)).toEqual(['buffer:2026-08-31', 'buffer:2026-09-07', 'buffer:2026-09-14']);
    expect(buffers.every((b) => b.hours === 3)).toBe(true);
    expect(buildWorkItems(bare({ goals: [{ ...goal, type: 'academic' }] }))).toEqual([]);
  });
});

describe('computeWeeklyLoad', () => {
  it('returns every week through the one containing semesterEnd', () => {
    const weeks = computeWeeklyLoad(student());
    expect(weeks).toHaveLength(16);
    expect(weeks[0]).toMatchObject({ weekStart: '2026-08-31', weekNumber: 1 });
    expect(weeks[15]).toMatchObject({ weekStart: '2026-12-14', weekNumber: 16 });
  });

  it.each([
    { credits: 0.85, load: 0.85, status: 'green' },
    { credits: 0.86, load: 0.86, status: 'amber' },
    { credits: 1, load: 1, status: 'amber' },
    { credits: 1.01, load: 1.01, status: 'red' },
  ])('a load of $load is $status', ({ credits, load, status }) => {
    // Capacity 10 h; upkeep = credits × 0.55 × pace, with pace chosen so demand = credits × 10.
    const input = bare({ courses: [course({ credits })], pace: { upkeep: 10 / 0.55 } });
    input.profile.slack = 0;
    input.profile.livingTimeH = 168 - 56 - 7 - 5 - 10;
    expect(weekOf(input, NORMAL_WEEK)).toMatchObject({ capacityH: 10, load, status });
  });

  it('shows 9.99 and red when there is work but no free time, and green when there is neither', () => {
    const input = student();
    input.profile.livingTimeH = 200;
    expect(weekOf(input, NORMAL_WEEK)).toMatchObject({ capacityH: 0, load: 9.99, status: 'red' });
    expect(weekOf({ ...input, courses: [] }, NORMAL_WEEK)).toMatchObject({ load: 0, status: 'green' });
  });

  it('is estimated until a week has a confirmed shift, unless there is no usual pattern', () => {
    const input = student({ shifts: [shift('2026-09-15T22:00:00Z', '2026-09-16T03:00:00Z')] });
    expect(weekOf(input, NORMAL_WEEK).confidence).toBe('confirmed');
    expect(weekOf(input, '2026-09-21').confidence).toBe('estimated');
    expect(weekOf(bare(), '2026-09-21').confidence).toBe('confirmed');
  });

  it('flags a day with two graded items due', () => {
    const input = bare({
      courses: [
        course({
          deliverables: [deliverable({ id: 'a' }), deliverable({ id: 'b', due: '2026-10-29T05:00:00Z' })], // both Oct 28
        }),
      ],
    });
    expect(weekOf(input, '2026-10-26').sameDayFlags).toEqual(['2026-10-28']);
  });

  it('flags one item due on the day of a 6 h+ shift, but not a shorter one', () => {
    const due = (hours: string) =>
      bare({
        courses: [course({ deliverables: [deliverable()] })],
        shiftPatterns: [{ day: 'WED', start: '12:00', end: hours, jobLabel: 'Cafe', offCampus: true }],
      });
    expect(weekOf(due('18:00'), '2026-10-26').sameDayFlags).toEqual(['2026-10-28']);
    expect(weekOf(due('17:30'), '2026-10-26').sameDayFlags).toEqual([]);
  });

  it('does not flag finished, TBA or ungraded items', () => {
    const input = bare({
      courses: [
        course({
          deliverables: [
            deliverable({ id: 'a' }),
            deliverable({ id: 'b', status: 'done' }),
            deliverable({ id: 'c', weightPct: 0 }),
            deliverable({ id: 'd', status: 'TBA', due: null }),
            deliverable({ id: 'e', status: 'TBA', due: null }),
          ],
        }),
      ],
    });
    expect(computeWeeklyLoad(input).flatMap((w) => w.sameDayFlags)).toEqual([]);
  });

  it('warns past 24 off-campus hours only with the work cap on and outside breaks', () => {
    const long = (day: 'MON' | 'TUE' | 'WED') => ({
      day,
      start: '08:00',
      end: '17:00',
      jobLabel: 'Shop',
      offCampus: true,
    });
    const input = bare({ shiftPatterns: [long('MON'), long('TUE'), long('WED')] }); // 27 h
    expect(weekOf(input, NORMAL_WEEK)).toMatchObject({ offCampusH: 27, overWorkCap: false });
    input.profile.intlWorkCap = true;
    expect(weekOf(input, NORMAL_WEEK).overWorkCap).toBe(true);
    expect(weekOf(input, '2026-11-09').overWorkCap).toBe(false);
    input.shiftPatterns = input.shiftPatterns.map((p) => ({ ...p, end: '16:00' })); // exactly 24 h
    expect(weekOf(input, NORMAL_WEEK).overWorkCap).toBe(false);
  });

  it('lists the three biggest items, counting applications together', () => {
    const input = student({
      courses: [course({ deliverables: [deliverable({ due: '2026-10-31T18:00:00Z' })] })],
      applications: [application({ hours: 4 }), application({ id: 'a2', hours: 4 })],
      goals: [{ id: 'g', type: 'career', title: 'Apply', target: '10', priority: 1, endDate: '2026-11-30' }],
    });
    expect(weekOf(input, '2026-10-26').topItems).toEqual(['2 applications', 'FNCE 341 Midterm', 'Recruiting time']);
  });

  it('gives the same result every time and leaves the input alone', () => {
    const input = student({
      courses: [course({ deliverables: [deliverable()] })],
      applications: [application()],
    });
    const original = structuredClone(input);
    expect(computeWeeklyLoad(input)).toEqual(computeWeeklyLoad(structuredClone(input)));
    expect(input).toEqual(original);
  });
});
