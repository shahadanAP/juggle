import { describe, expect, it } from 'vitest';
import { planNotifications } from '..';
import type { PlannerInput } from '../../types/index.js';
import { baseInput, course, deliverable, edm, week } from './fixture.js';

const quietInput = (over: Partial<PlannerInput> = {}) => baseInput(over);
const run = (over: Partial<Parameters<typeof planNotifications>[0]>) =>
  planNotifications({ input: quietInput(), prevWeeks: [], weeks: [], today: '2026-11-02', sentKeys: [], lastCheckins: ['2026-11-01'], ...over });

describe('planNotifications', () => {
  it('sends nothing on a quiet day', () => {
    expect(run({})).toEqual([]);
  });

  it('sends a crunch email only for weeks newly red and 14+ days away', () => {
    const weeks = [
      week({ weekStart: '2026-11-09', weekNumber: 10, status: 'red' }), // too soon
      week({ weekStart: '2026-11-16', weekNumber: 11, status: 'red', demandH: 45, capacityH: 40, topItems: ['FNCE 341 Midterm', '3 applications'] }),
      week({ weekStart: '2026-11-23', weekNumber: 12, status: 'red' }), // already red yesterday
    ];
    const prevWeeks = [week({ weekStart: '2026-11-16', status: 'amber' }), week({ weekStart: '2026-11-23', status: 'red' })];
    const out = run({ weeks, prevWeeks });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      kind: 'crunch',
      key: 'crunch:2026-11-16',
      subject: 'Heads-up: week 11 looks overloaded (45 h needed, 40 h free)',
    });
    expect(out[0].body).toContain('FNCE 341 Midterm, 3 applications');
  });

  it('sends a deadline email for graded items due in 3 days', () => {
    const c = course({
      id: 'c1',
      deliverables: [
        deliverable({ id: 'mid', title: 'Midterm', type: 'midterm', weightPct: 25, due: edm('2026-11-05T15:00') }),
        deliverable({ id: 'practice', title: 'Practice quiz', weightPct: 0, due: '2026-11-05T22:00:00Z' }),
        deliverable({ id: 'done', title: 'Done one', weightPct: 10, due: '2026-11-05T22:00:00Z', status: 'done' }),
        deliverable({ id: 'later', title: 'Later', weightPct: 10, due: '2026-11-06T22:00:00Z' }),
      ],
    });
    const out = run({ input: quietInput({ courses: [c] }) });
    expect(out).toEqual([
      {
        kind: 'deadline_soon',
        key: 'deadline:mid',
        subject: 'Coming up: FNCE 341 Midterm is due Thu, Nov 5',
        body: 'FNCE 341 Midterm (25%) is due Thu, Nov 5 at 3:00 PM. Your plan for the next few days shows the prep time for it.',
      },
    ]);
  });

  it('reminds on the morning of an apply-by day that comes before the deadline', () => {
    const app = {
      id: 'atb',
      company: 'ATB Financial',
      role: 'Summer analyst',
      deadline: edm('2026-11-20T23:59'),
      hours: 2.5,
      stage: 'researching' as const,
      submittedAt: null,
      applyBy: '2026-11-02',
      materials: ['Resume', 'Cover letter'],
    };
    const out = run({ input: quietInput({ applications: [app] }) });
    expect(out).toEqual([
      {
        kind: 'deadline_soon',
        key: 'apply:atb:2026-11-02',
        subject: 'Today: apply to ATB Financial',
        body:
          "You planned to send your ATB Financial (Summer analyst) application today, ahead of the Nov 20 deadline. You'll need: Resume, Cover letter. " +
          'Postings often fill early. Once it is sent, move it to Applied in Juggle.',
      },
    ]);
    // Not on other days, not once it's sent, not when the apply-by day is the deadline day.
    expect(run({ input: quietInput({ applications: [{ ...app, applyBy: '2026-11-03' }] }) })).toEqual([]);
    expect(run({ input: quietInput({ applications: [{ ...app, stage: 'applied' }] }) })).toEqual([]);
    expect(run({ input: quietInput({ applications: [{ ...app, deadline: edm('2026-11-02T23:59') }] }) })).toEqual([]);
  });

  it('sends the weekly review on Sundays only', () => {
    expect(run({ today: '2026-11-08', lastCheckins: ['2026-11-07'] })).toEqual([
      expect.objectContaining({ kind: 'weekly_review', key: 'review:2026-11-02' }),
    ]);
    expect(run({ today: '2026-11-07', lastCheckins: ['2026-11-06'] })).toEqual([]);
  });

  it('nudges once after 2 missed check-ins in a row', () => {
    expect(run({ today: '2026-11-02', lastCheckins: ['2026-10-31'] })).toEqual([]); // only Nov 1 missed
    const first = run({ today: '2026-11-02', lastCheckins: ['2026-10-30'] });
    expect(first).toEqual([expect.objectContaining({ kind: 'checkin_nudge', key: 'nudge:2026-10-31' })]);
    // Same streak the next day: same key, so it is skipped once sent.
    expect(run({ today: '2026-11-03', lastCheckins: ['2026-10-30'], sentKeys: ['nudge:2026-10-31'] })).toEqual([]);
  });

  it('merges everything due today into one digest, crunch first', () => {
    const c = course({ id: 'c1', deliverables: [deliverable({ id: 'mid', title: 'Midterm', weightPct: 25, due: '2026-11-11T22:00:00Z' })] });
    const out = run({
      input: quietInput({ courses: [c] }),
      today: '2026-11-08',
      lastCheckins: ['2026-11-07'],
      weeks: [week({ weekStart: '2026-11-23', weekNumber: 12, status: 'red' })],
    });
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('crunch');
    expect(out[0].key).toBe('crunch:2026-11-23,deadline:mid,review:2026-11-02');
    expect(out[0].subject).toMatch(/^Heads-up: week 12 .* \(\+2 more\)$/);
    expect(out[0].body).toContain('Your Sunday review is ready');
  });

  it('skips anything already sent, including parts of a sent digest', () => {
    const weeks = [week({ weekStart: '2026-11-23', weekNumber: 12, status: 'red' })];
    const out = run({ today: '2026-11-08', lastCheckins: ['2026-11-07'], weeks, sentKeys: ['crunch:2026-11-23,review:2026-11-02'] });
    expect(out).toEqual([]);
  });

  it('respects the notification settings', () => {
    const weeks = [week({ weekStart: '2026-11-23', weekNumber: 12, status: 'red' })];
    const off = quietInput();
    off.profile = { ...off.profile, notifications: { ...off.profile.notifications, crunch: false } };
    expect(run({ input: off, weeks })).toEqual([]);
    const allOff = quietInput();
    allOff.profile = { ...allOff.profile, notifications: { ...allOff.profile.notifications, email: false } };
    expect(run({ input: allOff, weeks, lastCheckins: [] })).toEqual([]);
  });
});
