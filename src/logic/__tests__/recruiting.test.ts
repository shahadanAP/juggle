import { describe, expect, it } from 'vitest';
import { buildWorkItems } from '../demand.js';
import { recruitingDone, withRecruitingDone, withRecruitingOpen } from '../recruiting.js';
import priya from '../../../seed/priya.json';
import type { PlannerInput } from '../../types/index.js';

const priyaInput = (): PlannerInput => structuredClone(((priya as { input?: PlannerInput }).input ?? priya) as PlannerInput);

describe('done applying', () => {
  it('stops application prep and later recruiting time, and keeps the board as it was', () => {
    const input = priyaInput();
    const before = buildWorkItems(input);
    expect(before.some((w) => w.kind === 'application')).toBe(true);
    const done = withRecruitingDone(input, '2026-11-27', ' RBC summer analyst ');
    expect(recruitingDone(done)).toEqual({ doneAt: '2026-11-27', note: 'RBC summer analyst' });
    const after = buildWorkItems(done);
    expect(after.some((w) => w.kind === 'application')).toBe(false);
    expect(after.filter((w) => w.kind === 'buffer').every((w) => w.taskId.slice(7) < '2026-11-27')).toBe(true);
    expect(done.applications).toEqual(input.applications);
  });

  it('can start again', () => {
    const input = priyaInput();
    const again = withRecruitingOpen(withRecruitingDone(input, '2026-11-27'));
    expect(recruitingDone(again)).toBeNull();
    expect(buildWorkItems(again).length).toBe(buildWorkItems(input).length);
  });
});
