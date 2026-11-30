import priya from '../../../seed/priya.json';
import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { draftsToActivities, readCommitments } from '../readCommitments.js';
import { MAX_SHORT_NIGHTS, NO_CHOICES, OVERRIDE_KINDS, SPEED_MAX, rescue, rescueTasks } from '../rescue.js';
import { buildSchedule } from '../full.js';
import { addDays, instantMs } from '../time.js';

const input = structuredClone(priya) as unknown as PlannerInput;
const now = '2026-10-26T15:00:00Z';
const tz = input.profile.timezone;
const tasks = rescueTasks(input, now, 7);
const schedule = buildSchedule(input, { from: now });
const busy = draftsToActivities(readCommitments('I need to work Tuesday, Wednesday and Thursday 9am to 8pm. A mandatory meeting Wednesday 6pm to 8pm.', '2026-10-26').items, now, 7, tz);
const first = rescue(input, schedule, tasks, busy, now);
const settled = { ...NO_CHOICES, clashes: Object.fromEntries(first.clashes.map((c) => [c.id, 'accept' as const])) };

describe('making it fit, step by step', () => {
  const base = rescue(input, schedule, tasks, busy, now, settled);

  it('asks for protected time first, then late nights, and only then other plans or classes', () => {
    expect(OVERRIDE_KINDS).toEqual(['free', 'life', 'sleep', 'optional', 'class']);
    const suggested = base.offers.filter((o) => o.state === 'suggested');
    const latest = Math.max(...suggested.map((o) => OVERRIDE_KINDS.indexOf(o.kind)));
    // With the suggestion taken, no unused time of an earlier kind would still add anything.
    const plan = (ids: string[]) => rescue(input, schedule, tasks, busy, now, { ...settled, overrides: ids }).plan.shortH;
    const withSuggestion = plan(suggested.map((o) => o.id));
    // A night that would make three short nights in a row is never suggested (MAX_SHORT_NIGHTS).
    const nights = new Set(suggested.filter((o) => o.kind === 'sleep').map((o) => o.date));
    const run = (d: string) => 1 + [-2, -1, 1, 2].filter((k) => nights.has(addDays(d, k))).length;
    const allowed = (o: (typeof base.offers)[number]) => o.kind !== 'sleep' || (run(o.date) <= MAX_SHORT_NIGHTS && !(nights.has(addDays(o.date, -1)) && nights.has(addDays(o.date, 1))) && !(nights.has(addDays(o.date, -1)) && nights.has(addDays(o.date, -2))) && !(nights.has(addDays(o.date, 1)) && nights.has(addDays(o.date, 2))));
    const unused = base.offers.filter((o) => o.state === 'other' && OVERRIDE_KINDS.indexOf(o.kind) < latest && allowed(o)).slice(0, 4);
    for (const o of unused) expect(plan([...suggested.map((x) => x.id), o.id])).toBeGreaterThan(withSuggestion - 0.25);
  });

  it(`then offers to plan the short work at most ${SPEED_MAX * 100}% faster, never more than is missing`, () => {
    expect(base.shortIfSuggestedH).toBeGreaterThan(0);
    expect(base.speedUp.length).toBeGreaterThan(0);
    for (const s of base.speedUp) {
      const task = tasks.find((t) => t.id === s.taskId)!;
      expect(s.cutH).toBeGreaterThan(0);
      expect(s.cutH).toBeLessThanOrEqual(SPEED_MAX * task.needH + 0.01);
    }
    expect(base.shortIfSpedUpH).toBeLessThanOrEqual(base.shortIfSuggestedH);
  });

  it('plans agreed speed-ups at their new length', () => {
    const cut = base.speedUp[0];
    const faster = rescue(input, schedule, tasks, busy, now, { ...settled, speedUp: { [cut.taskId]: cut.cutH } });
    const before = base.plan.outcomes.find((o) => o.task.id === cut.taskId)!.task.needH;
    expect(faster.plan.outcomes.find((o) => o.task.id === cut.taskId)!.task.needH).toBeCloseTo(before - cut.cutH, 2);
  });

  it('keeps free stretches free of study, and the hours go elsewhere instead of being dropped', () => {
    const easy = rescue(input, schedule, tasks, [], now);
    const day = easy.plan.sessions[0];
    const off = { start: day.start, end: new Date(instantMs(day.start) + 4 * 3_600_000).toISOString() };
    const freed = rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, timeOff: [off] });
    for (const s of freed.plan.sessions) expect(instantMs(s.start) < instantMs(off.end) && instantMs(off.start) < instantMs(s.end)).toBe(false);
    const hours = (r: typeof easy) => r.plan.outcomes.reduce((sum, o) => sum + o.plannedH, 0);
    // Whatever was there moved: only what truly can't fit elsewhere goes missing.
    expect(hours(freed) + freed.plan.shortH).toBeCloseTo(hours(easy) + easy.plan.shortH, 1);
  });

  it('is the same every time', () => {
    expect(rescue(input, schedule, tasks, busy, now, settled)).toEqual(base);
  });
}, 60_000);
