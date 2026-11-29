import { describe, expect, it } from 'vitest';
import { applicationStageFor, pendingFollowUps } from '../followUp.js';
import { testInput } from '../../components/week/__tests__/weekFixture.js';

const NONE = new Set<string>();

describe('pendingFollowUps: study blocks', () => {
  it('asks about a past block with no answer and not marked done', () => {
    const input = testInput();
    const schedule = {
      blocks: [{ id: 'b1', taskId: 't1', title: 'FNCE 341 midterm prep', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: false }],
      unplaced: [],
      options: [],
    };
    const asks = pendingFollowUps(input, schedule, '2026-10-21T18:00:00Z', NONE);
    expect(asks).toHaveLength(1);
    expect(asks[0].id).toBe('b1');
  });

  it('never asks about a block already marked done, or already answered', () => {
    const input = testInput();
    input.checkins = [{ date: '2026-10-19', results: { b2: 'done' } }];
    const schedule = {
      blocks: [
        { id: 'b1', taskId: 't1', title: 'A', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: true },
        { id: 'b2', taskId: 't1', title: 'B', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: false },
      ],
      unplaced: [],
      options: [],
    };
    expect(pendingFollowUps(input, schedule, '2026-10-21T18:00:00Z', NONE)).toEqual([]);
  });

  it('does not ask about today’s block, even if its time has passed, before the day is over', () => {
    const input = testInput();
    const schedule = {
      blocks: [{ id: 'b1', taskId: 't1', title: 'A', kind: 'study' as const, start: '2026-10-21T14:00:00Z', end: '2026-10-21T16:00:00Z', pinned: false, done: false }],
      unplaced: [],
      options: [],
    };
    // Same local day, evening: still too soon.
    expect(pendingFollowUps(input, schedule, '2026-10-21T23:00:00Z', NONE)).toEqual([]);
  });

  it('skips a buffer block: there is nothing to confirm about open catch-up time', () => {
    const input = testInput();
    const schedule = {
      blocks: [{ id: 'b1', taskId: 'buffer', title: 'Buffer', kind: 'buffer' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: false }],
      unplaced: [],
      options: [],
    };
    expect(pendingFollowUps(input, schedule, '2026-10-21T18:00:00Z', NONE)).toEqual([]);
  });

  it('never asks about an id the caller has already dismissed', () => {
    const input = testInput();
    const schedule = {
      blocks: [{ id: 'b1', taskId: 't1', title: 'A', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: false }],
      unplaced: [],
      options: [],
    };
    expect(pendingFollowUps(input, schedule, '2026-10-21T18:00:00Z', new Set(['b1']))).toEqual([]);
  });
});

describe('pendingFollowUps: applications', () => {
  it('asks about an application still Researching a day after its deadline', () => {
    const input = testInput();
    input.applications = [{ id: 'a1', company: 'Acme', role: 'Analyst', deadline: '2026-10-19T18:00:00Z', hours: 2.5, stage: 'researching' }];
    const asks = pendingFollowUps(input, null, '2026-10-21T18:00:00Z', NONE);
    expect(asks).toHaveLength(1);
    expect(asks[0].id).toBe('application:a1');
  });

  it('gives a day’s grace right after the deadline before asking', () => {
    const input = testInput();
    input.applications = [{ id: 'a1', company: 'Acme', role: 'Analyst', deadline: '2026-10-19T18:00:00Z', hours: 2.5, stage: 'researching' }];
    expect(pendingFollowUps(input, null, '2026-10-19T19:00:00Z', NONE)).toEqual([]);
  });

  it('never asks once the stage has moved on, or it was marked submitted', () => {
    const input = testInput();
    input.applications = [
      { id: 'a1', company: 'Acme', role: 'Analyst', deadline: '2026-10-19T18:00:00Z', hours: 2.5, stage: 'applied' },
      { id: 'a2', company: 'Globex', role: 'Associate', deadline: '2026-10-19T18:00:00Z', hours: 2.5, stage: 'researching', submittedAt: '2026-10-18T10:00:00Z' },
    ];
    expect(pendingFollowUps(input, null, '2026-10-21T18:00:00Z', NONE)).toEqual([]);
  });
});

describe('applicationStageFor', () => {
  it('maps "sent" to applied and "notYet" to no change', () => {
    expect(applicationStageFor('sent')).toBe('applied');
    expect(applicationStageFor('notYet')).toBeNull();
  });
});
