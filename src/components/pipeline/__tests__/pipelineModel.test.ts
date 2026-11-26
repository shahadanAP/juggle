// Prep hours, sent dates and carried-over work survive board changes.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/engine', () => ({ buildPlanSchedule: vi.fn(), moveStage: vi.fn() }));

import { buildPlanSchedule, moveStage } from '../../../lib/engine';
import type { ApplicationTask, PlanBlock, ScheduleResult } from '../../../types';
import { testInput } from '../../week/__tests__/weekFixture';
import { appFromForm, formFromApp, moveApplication, validateForm } from '../pipelineModel';
import { rebuildForApplications } from '../planRebuild';

const NOW = '2026-10-20T16:00:00Z';
const TZ = 'America/Edmonton';
const APP: ApplicationTask = { id: 'atb', company: 'ATB', role: 'Analyst', deadline: '2026-10-30T05:59:00Z', hours: 8, stage: 'researching' };
const SENT: ApplicationTask = { ...APP, stage: 'applied', submittedAt: '2026-10-10T18:00:00Z' };

function block(id: string, taskId: string): PlanBlock {
  return { id, taskId, title: id, kind: 'study', start: '2026-10-22T15:00:00Z', end: '2026-10-22T16:00:00Z', pinned: false, done: false };
}

beforeEach(() => {
  // A playbook that zeroes the hours of sent applications.
  vi.mocked(moveStage).mockImplementation((a, stage, now) => (stage === 'applied' ? { ...a, stage, submittedAt: now, hours: 0 } : { ...a, stage }));
  // A scheduler that only knows the planner input: no carried-over work.
  vi.mocked(buildPlanSchedule).mockReturnValue({ blocks: [], unplaced: [], options: [] });
});

describe('application edits', () => {
  it('keeps prep hours through Applied and back', () => {
    const back = moveApplication(moveApplication(APP, 'applied', NOW), 'researching', NOW);
    expect(back).toMatchObject({ stage: 'researching', hours: 8, submittedAt: null });
  });

  it('clears the applied date when the student does, and keeps it for interviews', () => {
    const form = { ...formFromApp(SENT, TZ), appliedOn: '' };
    expect(validateForm(form, '2026-10-20', SENT)).toEqual({});
    expect(appFromForm(form, SENT, 'atb', NOW, TZ).submittedAt).toBeNull();
    expect(validateForm({ ...form, stage: 'interview' }, '2026-10-20', { ...SENT, stage: 'interview' }).appliedOn).toMatch(/Keep a date/);
  });
});

describe('rebuilding after a board change', () => {
  const schedule: ScheduleResult = {
    blocks: [block('carry:prep:x#2', 'carry:prep:x#1'), block('c2', 'carry:app:atb#1')],
    unplaced: [
      { taskId: 'carry:prep:y#1', title: 'Case prep', hours: 2, reason: 'No room' },
      { taskId: 'carry:app:atb#2', title: 'ATB', hours: 1, reason: 'No room' },
    ],
    options: [],
  };
  const input = { ...testInput(), applications: [APP] };

  it('never drops carried-over hours', () => {
    const next = { ...input, applications: [{ ...APP, hours: 5 }] };
    const s = rebuildForApplications(input, next, schedule, NOW).schedule!;
    expect(s.blocks.map((b) => b.id).sort()).toEqual(['c2', 'carry:prep:x#2']);
    expect(s.unplaced).toEqual(schedule.unplaced);
  });

  it('frees carried work only for an application that was sent', () => {
    const s = rebuildForApplications(input, { ...input, applications: [SENT] }, schedule, NOW).schedule!;
    expect(s.blocks.map((b) => b.id)).toEqual(['carry:prep:x#2']);
    expect(s.unplaced.map((u) => u.taskId)).toEqual(['carry:prep:y#1']);
  });
});
