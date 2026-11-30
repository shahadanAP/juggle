import type { Session } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { PlanBlock, RebalanceResult, ScheduleResult } from '../../types';
import { priyaPreviewInput } from '../__preview__/fixture';
import { appReducer, canUndo, initialAppState, newUserState, shouldSave, type AppStoreState } from '../appReducer';

const block = (id: string, start: string): PlanBlock => ({
  id,
  taskId: id.split('#')[0],
  title: id,
  kind: 'study',
  start,
  end: start.replace('T15', 'T16'),
  pinned: false,
  done: false,
});

const scheduleA: ScheduleResult = {
  blocks: [block('prep:a#1', '2026-11-24T15:00:00Z'), block('prep:b#1', '2026-11-25T15:00:00Z')],
  unplaced: [],
  options: [],
};
const scheduleB: ScheduleResult = {
  blocks: [block('prep:a#1', '2026-11-26T15:00:00Z'), block('prep:b#1', '2026-11-25T15:00:00Z')],
  unplaced: [],
  options: [],
};
const result: RebalanceResult = {
  schedule: scheduleB,
  diff: {
    moved: [
      {
        blockId: 'prep:a#1',
        title: 'prep:a#1',
        from: { start: '2026-11-24T15:00:00Z', end: '2026-11-24T16:00:00Z' },
        to: { start: '2026-11-26T15:00:00Z', end: '2026-11-26T16:00:00Z' },
      },
    ],
    added: [],
    removed: [],
    protectedTouched: false,
  },
};

const session = { user: { id: 'u1', email: 'p@example.com' }, access_token: 't' } as unknown as Session;

function signedInWithPlan(): AppStoreState {
  let s = appReducer(initialAppState, { type: 'READY', session });
  s = appReducer(s, { type: 'STATE_LOADED', state: newUserState(priyaPreviewInput(), scheduleA) });
  return s;
}

describe('appReducer: rebalance + undo', () => {
  it('applies a rebalance and undo restores the old schedule and input exactly', () => {
    const start = signedInWithPlan();
    const originalInput = start.state!.input;
    const newInput = { ...originalInput, oneOffEvents: [...originalInput.oneOffEvents, { id: 'e', title: 'Interview', start: 'a', end: 'b' }] };

    const applied = appReducer(start, { type: 'REBALANCE_APPLIED', before: scheduleA, input: newInput, result });
    expect(applied.state!.schedule).toBe(scheduleB);
    expect(applied.state!.input).toBe(newInput);
    expect(applied.state!.lastRebalance).toEqual({ before: scheduleA, beforeInput: originalInput, result, explanation: null });
    expect(canUndo(applied)).toBe(true);

    const undone = appReducer(applied, { type: 'REBALANCE_UNDONE' });
    expect(undone.state!.schedule).toBe(scheduleA);
    expect(undone.state!.schedule).toEqual(structuredClone(scheduleA));
    expect(undone.state!.input).toBe(originalInput);
    expect(undone.state!.lastRebalance).toBeNull();
    expect(canUndo(undone)).toBe(false);
  });

  it('accept keeps the new schedule and clears undo', () => {
    const applied = appReducer(signedInWithPlan(), {
      type: 'REBALANCE_APPLIED',
      before: scheduleA,
      input: priyaPreviewInput(),
      result,
    });
    const accepted = appReducer(applied, { type: 'REBALANCE_ACCEPTED' });
    expect(accepted.state!.schedule).toBe(scheduleB);
    expect(accepted.state!.lastRebalance).toBeNull();
    expect(canUndo(accepted)).toBe(false);
    expect(appReducer(accepted, { type: 'REBALANCE_UNDONE' })).toBe(accepted);
  });

  it('stores the explanation on lastRebalance', () => {
    const applied = appReducer(signedInWithPlan(), { type: 'REBALANCE_APPLIED', before: scheduleA, input: priyaPreviewInput(), result });
    const explained = appReducer(applied, { type: 'REBALANCE_EXPLAINED', explanation: { text: 'Moved.', source: 'template' } });
    expect(explained.state!.lastRebalance!.explanation).toEqual({ text: 'Moved.', source: 'template' });
    expect(canUndo(explained)).toBe(true);
  });

  it('still undoes after a reload, from the input saved with the change', () => {
    const originalInput = priyaPreviewInput();
    const changedInput = { ...originalInput, oneOffEvents: [...originalInput.oneOffEvents, { id: 'e', title: 'Interview', start: 'a', end: 'b' }] };
    const s = appReducer(appReducer(initialAppState, { type: 'READY', session }), {
      type: 'STATE_LOADED',
      state: { ...newUserState(changedInput, scheduleB), lastRebalance: { before: scheduleA, beforeInput: originalInput, result, explanation: null } },
    });
    expect(s.undoInput).toBeNull();
    expect(canUndo(s)).toBe(true);
    const undone = appReducer(s, { type: 'REBALANCE_UNDONE' });
    expect(undone.state!.input).toBe(originalInput);
    expect(undone.state!.schedule).toBe(scheduleA);
    expect(undone.state!.lastRebalance).toBeNull();
  });

  it('cannot undo a change saved before the input was kept with it', () => {
    const s = appReducer(appReducer(initialAppState, { type: 'READY', session }), {
      type: 'STATE_LOADED',
      state: { ...newUserState(priyaPreviewInput(), scheduleB), lastRebalance: { before: scheduleA, result, explanation: null } },
    });
    expect(canUndo(s)).toBe(false);
    expect(appReducer(s, { type: 'REBALANCE_UNDONE' })).toBe(s);
  });
});

describe('appReducer: saving', () => {
  it('saves edits when signed in, debouncing via revisions', () => {
    let s = signedInWithPlan();
    expect(shouldSave(s)).toBe(false);
    s = appReducer(s, { type: 'INPUT_UPDATED', input: { ...s.state!.input, goals: [] } });
    expect(shouldSave(s)).toBe(true);
    s = appReducer(s, { type: 'SAVE_STARTED' });
    expect(shouldSave(s)).toBe(false);
    const rev = s.revision;
    s = appReducer(s, { type: 'SCHEDULE_SET', schedule: scheduleB }); // edit during save
    s = appReducer(s, { type: 'SAVE_SUCCEEDED', revision: rev });
    expect(s.saveStatus).toBe('pending');
    expect(shouldSave(s)).toBe(true);
    s = appReducer(s, { type: 'SAVE_SUCCEEDED', revision: s.revision });
    expect(s.saveStatus).toBe('saved');
    expect(shouldSave(s)).toBe(false);
  });

  it('keeps data on a save error and retries on request', () => {
    let s = signedInWithPlan();
    s = appReducer(s, { type: 'INPUT_UPDATED', input: { ...s.state!.input, goals: [] } });
    s = appReducer(s, { type: 'SAVE_STARTED' });
    s = appReducer(s, { type: 'SAVE_FAILED', message: 'offline' });
    expect(s.saveStatus).toBe('error');
    expect(s.saveError).toBe('offline');
    expect(s.state!.input.goals).toEqual([]);
    expect(shouldSave(s)).toBe(false);
    s = appReducer(s, { type: 'SAVE_RETRY' });
    expect(shouldSave(s)).toBe(true);
  });

  it('never saves in demo mode, and exiting the demo restores the previous state', () => {
    const signedIn = signedInWithPlan();
    let s = appReducer(signedIn, { type: 'DEMO_STARTED', state: newUserState(priyaPreviewInput(), null) });
    expect(s.mode).toBe('demo');
    s = appReducer(s, { type: 'INPUT_UPDATED', input: { ...s.state!.input, goals: [] } });
    expect(shouldSave(s)).toBe(false);
    s = appReducer(s, { type: 'DEMO_EXITED' });
    expect(s.mode).toBe('signedIn');
    expect(s.state).toBe(signedIn.state);
    expect(s.revision).toBe(signedIn.revision);
    expect(shouldSave(s)).toBe(false);
  });

  it('never saves for anonymous users', () => {
    let s = appReducer(initialAppState, { type: 'READY', session: null });
    s = appReducer(s, { type: 'PLAN_CREATED', state: newUserState(priyaPreviewInput()) });
    expect(s.mode).toBe('anonymous');
    expect(s.state).not.toBeNull();
    expect(shouldSave(s)).toBe(false);
  });
});

describe('appReducer: input updates', () => {
  it('applies several updater functions in a row without losing any', () => {
    let s = signedInWithPlan();
    s = appReducer(s, { type: 'INPUT_TRANSFORMED', fn: (i) => ({ ...i, goals: i.goals.slice(0, 2) }) });
    s = appReducer(s, { type: 'INPUT_TRANSFORMED', fn: (i) => ({ ...i, breakWeeks: [] }) });
    expect(s.state!.input.goals).toHaveLength(2);
    expect(s.state!.input.breakWeeks).toEqual([]);
    expect(shouldSave(s)).toBe(true);
  });
});

describe('appReducer: auth', () => {
  it('signing in discards a demo and starts loading', () => {
    let s = appReducer(initialAppState, { type: 'READY', session: null });
    s = appReducer(s, { type: 'DEMO_STARTED', state: newUserState(priyaPreviewInput()) });
    s = appReducer(s, { type: 'SIGNED_IN', session });
    expect(s).toMatchObject({ mode: 'signedIn', state: null, stateLoading: true, beforeDemo: null });
  });

  it('signing out clears everything', () => {
    const s = appReducer(signedInWithPlan(), { type: 'SIGNED_OUT' });
    expect(s).toMatchObject({ mode: 'anonymous', state: null, session: null, ready: true });
  });

  it('delete clears state but stays signed in', () => {
    const s = appReducer(signedInWithPlan(), { type: 'DATA_DELETED' });
    expect(s).toMatchObject({ mode: 'signedIn', state: null });
    expect(shouldSave(s)).toBe(false);
  });
});

describe('appReducer: no-op updates', () => {
  it('an updater that returns the same object changes nothing (no revision bump, nothing to save)', () => {
    const base = { ...initialAppState, mode: 'signedIn' as const, ready: true, state: newUserState(priyaPreviewInput()) };
    expect(appReducer(base, { type: 'INPUT_TRANSFORMED', fn: (i) => i })).toBe(base);
    expect(appReducer(base, { type: 'STATE_TRANSFORMED', fn: (s) => s })).toBe(base);
    const next = appReducer(base, { type: 'INPUT_TRANSFORMED', fn: (i) => ({ ...i }) });
    expect(next.revision).toBe(1);
    expect(shouldSave(next)).toBe(true);
  });
});
