import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { lifeBusy } from '../day.js';
import { buildSchedule } from '../full.js';
import { REAL_DAY } from '../methods.js';
import { makeRoom } from '../room.js';
import { withRoom } from '../settings.js';
import { instantMs } from '../time.js';
import { course, deliverable, student } from './fixtures.js';

const FROM = '2026-10-19T14:00:00Z';
const exam = (id: string, day: string) => deliverable({ id, due: `2026-10-${day}T21:00:00Z`, weightPct: 40 });
const crowded: PlannerInput = student({
  courses: ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
    course({ id, code: `C ${id}`, difficulty: 'hard', targetBand: 'A', deliverables: [exam(`x${id}`, String(23 + i))] }),
  ),
});
const plan = buildSchedule(crowded, { from: FROM, method: REAL_DAY });
const missing = (s: typeof plan) => s.unplaced.reduce((sum, u) => sum + u.hours, 0);

describe('make room', () => {
  const room = makeRoom(crowded, plan, FROM);

  it('suggests plans that really place more, with honest numbers', () => {
    expect(missing(plan)).toBeGreaterThan(0);
    expect(room.plans.length).toBeGreaterThan(0);
    for (const p of room.plans) {
      expect(p.leftH).toBeCloseTo(missing(p.schedule), 1);
      expect(p.placedH).toBeCloseTo(missing(plan) - missing(p.schedule), 1);
      expect(p.placedH).toBeGreaterThan(0);
    }
  });

  it('never moves protected time that is locked', () => {
    for (const p of room.plans) expect(p.costs.filter((c) => c.kind === 'move_protected')).toEqual([]);
  });

  it('still keeps study out of sleep, classes, shifts, meals and travel', () => {
    for (const p of room.plans) {
      const busy = lifeBusy(p.input, '2026-10-19', '2026-11-15');
      for (const b of p.schedule.blocks) {
        expect(busy.filter((x) => x.startMs < instantMs(b.end) && x.endMs > instantMs(b.start)), b.title).toEqual([]);
      }
    }
  });

  it('only moves a block the student unlocked, and gives the same answer every time', () => {
    const open = withRoom(crowded, { movable: ['p1'] });
    const found = makeRoom(open, plan, FROM);
    expect(makeRoom(open, plan, FROM).plans.map((p) => [p.id, p.leftH, p.cost])).toEqual(found.plans.map((p) => [p.id, p.leftH, p.cost]));
    for (const c of found.plans.flatMap((p) => p.costs)) if (c.kind === 'move_protected') expect(c.move.blockId).toBe('p1');
  }, 30_000); // plans the term many times over

  it('has nothing to suggest when everything fits', () => {
    const easy = student();
    expect(makeRoom(easy, buildSchedule(easy, { from: FROM, method: REAL_DAY }), FROM).plans).toEqual([]);
  });
});
