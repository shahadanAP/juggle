import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { lifeBusy } from '../day.js';
import { buildSchedule } from '../full.js';
import { instantMs } from '../time.js';
import { course, deliverable, student } from './fixtures.js';

const FROM = '2026-10-19T14:00:00Z';
const due = (id: string, day: string, type: 'midterm' | 'assignment' = 'midterm') =>
  deliverable({ id, type, due: `2026-${day}T21:00:00Z`, weightPct: 30 });
const input: PlannerInput = student({
  courses: [course({ deliverables: [due('a', '10-28'), due('b', '11-04', 'assignment'), due('c', '11-18')] })],
  applications: [{ id: 'x', company: 'ATB', role: 'Analyst', deadline: '2026-10-30T18:00:00Z', hours: 4, stage: 'researching' }],
});
const plan = buildSchedule(input, { from: FROM, catchUp: true, realistic: true });
const hours = (ms: number) => ms / 3_600_000;

describe('a realistic schedule', () => {
  it('keeps every block out of travel, rest, meals, free time and changeovers', () => {
    const busy = lifeBusy(input, '2026-10-19', '2026-11-22');
    expect(plan.blocks.length).toBeGreaterThan(0);
    for (const b of plan.blocks) {
      const clash = busy.filter((x) => x.startMs < instantMs(b.end) && x.endMs > instantMs(b.start));
      expect(clash, b.title).toEqual([]);
    }
  });

  it('never studies for more than the long-run limit without a long break', () => {
    const spans = plan.blocks.map((b) => [instantMs(b.start), instantMs(b.end)]).sort((a, b) => a[0] - b[0]);
    let run = 0;
    spans.forEach(([start, end], i) => {
      run = i > 0 && hours(start - spans[i - 1][1]) < 0.75 ? run + hours(end - start) : hours(end - start);
      expect(run).toBeLessThanOrEqual(3);
    });
  });

  it('only lets flexible work finish late', () => {
    for (const b of plan.blocks.filter((x) => x.title.endsWith('(catch-up)'))) {
      expect(b.taskId.startsWith('upkeep:') || b.taskId.startsWith('buffer:')).toBe(true);
    }
  });

  it('leaves the plan exactly as before when realism is not asked for', () => {
    expect(buildSchedule(input, { from: FROM })).toEqual(buildSchedule(input, { from: FROM, catchUp: false, realistic: false }));
  });
});
