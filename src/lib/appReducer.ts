/**
 * Pure state machine behind `useApp()`. No I/O here: the provider in appState.tsx does
 * Supabase calls and logic calls, then dispatches the results. Tested in __tests__/appReducer.test.ts.
 */
import type { Session } from '@supabase/supabase-js';
import type { ExplainResponse, PlannerInput, RebalanceResult, ScheduleResult, UserState } from '../types';

export type AppMode = 'anonymous' | 'demo' | 'signedIn';
export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';
export type DemoStatus = 'idle' | 'loading' | 'unavailable' | 'error';

export interface AppStoreState {
  mode: AppMode;
  /** False until the first auth check (and dev mock loading) has finished. */
  ready: boolean;
  session: Session | null;
  /** True while the signed-in user's saved plan is loading. */
  stateLoading: boolean;
  loadError: string | null;
  state: UserState | null;
  /** Bumps on every change the user makes; saving catches `savedRevision` up to it. */
  revision: number;
  savedRevision: number;
  saveStatus: SaveStatus;
  saveError: string | null;
  /** Revision of the last accepted rebalance until a save includes it (then Google Calendar can sync), else null. */
  acceptedRevision: number | null;
  /** Undo for the last rebalance: the input before it, in memory (a saved copy is in `state.lastRebalance.beforeInput`). */
  undoInput: PlannerInput | null;
  /** What to go back to when the demo ends. */
  beforeDemo: Pick<AppStoreState, 'mode' | 'state' | 'revision' | 'savedRevision' | 'undoInput' | 'acceptedRevision'> | null;
  demoStatus: DemoStatus;
}

export const initialAppState: AppStoreState = {
  mode: 'anonymous',
  ready: false,
  session: null,
  stateLoading: false,
  loadError: null,
  state: null,
  revision: 0,
  savedRevision: 0,
  saveStatus: 'idle',
  saveError: null,
  acceptedRevision: null,
  undoInput: null,
  beforeDemo: null,
  demoStatus: 'idle',
};

export type AppAction =
  | { type: 'READY'; session: Session | null }
  | { type: 'SESSION_UPDATED'; session: Session }
  | { type: 'SIGNED_IN'; session: Session }
  | { type: 'SIGNED_OUT' }
  | { type: 'STATE_LOADING' }
  | { type: 'STATE_LOADED'; state: UserState | null }
  | { type: 'STATE_LOAD_FAILED'; message: string }
  | { type: 'DEMO_LOADING' }
  | { type: 'DEMO_STARTED'; state: UserState }
  | { type: 'DEMO_UNAVAILABLE' }
  | { type: 'DEMO_FAILED' }
  | { type: 'DEMO_EXITED' }
  | { type: 'PLAN_CREATED'; state: UserState }
  | { type: 'INPUT_UPDATED'; input: PlannerInput }
  /** `fn` must be pure (React may call reducers twice in dev). */
  | { type: 'INPUT_TRANSFORMED'; fn: (input: PlannerInput) => PlannerInput }
  | { type: 'STATE_TRANSFORMED'; fn: (state: UserState) => UserState }
  | { type: 'SCHEDULE_SET'; schedule: ScheduleResult | null }
  | { type: 'REBALANCE_APPLIED'; before: ScheduleResult; input: PlannerInput; result: RebalanceResult }
  | { type: 'REBALANCE_EXPLAINED'; explanation: ExplainResponse }
  | { type: 'REBALANCE_ACCEPTED' }
  | { type: 'REBALANCE_UNDONE' }
  | { type: 'DATA_DELETED' }
  | { type: 'SAVE_STARTED' }
  | { type: 'SAVE_SUCCEEDED'; revision: number }
  | { type: 'SAVE_FAILED'; message: string }
  | { type: 'SAVE_RETRY' };

/** A fresh UserState around a planner input. */
export function newUserState(input: PlannerInput, schedule: ScheduleResult | null = null): UserState {
  return { tier: 'free', upgradeIntentAt: null, input, schedule, lastRebalance: null };
}

/** Apply a user edit: bump the revision so the provider saves it (signed-in only). */
function edited(s: AppStoreState, state: UserState | null, extra: Partial<AppStoreState> = {}): AppStoreState {
  return { ...s, ...extra, state, revision: s.revision + 1, saveStatus: 'pending', saveError: null };
}

export function appReducer(s: AppStoreState, a: AppAction): AppStoreState {
  switch (a.type) {
    case 'READY':
      return {
        ...s,
        ready: true,
        session: a.session,
        mode: a.session ? 'signedIn' : s.mode,
        stateLoading: a.session ? true : s.stateLoading,
      };
    case 'SESSION_UPDATED':
      return { ...s, session: a.session };
    case 'SIGNED_IN':
      // Any demo in progress is discarded: demo data is never saved to an account.
      return {
        ...initialAppState,
        ready: true,
        mode: 'signedIn',
        session: a.session,
        stateLoading: true,
      };
    case 'SIGNED_OUT':
      return { ...initialAppState, ready: true };
    case 'STATE_LOADING':
      return { ...s, stateLoading: true, loadError: null };
    case 'STATE_LOADED':
      return {
        ...s,
        stateLoading: false,
        loadError: null,
        state: a.state,
        revision: 0,
        savedRevision: 0,
        saveStatus: 'idle',
        saveError: null,
        acceptedRevision: null,
        undoInput: null,
      };
    case 'STATE_LOAD_FAILED':
      return { ...s, stateLoading: false, loadError: a.message };

    case 'DEMO_LOADING':
      return { ...s, demoStatus: 'loading' };
    case 'DEMO_STARTED':
      return {
        ...s,
        mode: 'demo',
        demoStatus: 'idle',
        beforeDemo:
          s.mode === 'demo'
            ? s.beforeDemo
            : {
                mode: s.mode,
                state: s.state,
                revision: s.revision,
                savedRevision: s.savedRevision,
                undoInput: s.undoInput,
                acceptedRevision: s.acceptedRevision,
              },
        state: a.state,
        acceptedRevision: null,
        undoInput: null,
        saveError: null,
      };
    case 'DEMO_UNAVAILABLE':
      return { ...s, demoStatus: 'unavailable' };
    case 'DEMO_FAILED':
      return { ...s, demoStatus: 'error' };
    case 'DEMO_EXITED': {
      if (s.mode !== 'demo') return s;
      const back = s.beforeDemo ?? { mode: 'anonymous', state: null, revision: 0, savedRevision: 0, undoInput: null, acceptedRevision: null };
      return { ...s, ...back, mode: back.mode === 'demo' ? 'anonymous' : back.mode, beforeDemo: null, demoStatus: 'idle' };
    }

    case 'PLAN_CREATED':
      return edited(s, a.state, { undoInput: null });
    case 'INPUT_UPDATED':
      if (!s.state) return s;
      return edited(s, { ...s.state, input: a.input });
    case 'INPUT_TRANSFORMED': {
      if (!s.state) return s;
      const input = a.fn(s.state.input);
      // An updater that changes nothing (returns the same object) isn't an edit: nothing to save.
      if (input === s.state.input) return s;
      return edited(s, { ...s.state, input });
    }
    case 'STATE_TRANSFORMED': {
      if (!s.state) return s;
      const state = a.fn(s.state);
      if (state === s.state) return s;
      return edited(s, state);
    }
    case 'SCHEDULE_SET':
      if (!s.state) return s;
      return edited(s, { ...s.state, schedule: a.schedule });

    case 'REBALANCE_APPLIED':
      if (!s.state) return s;
      return edited(
        s,
        {
          ...s.state,
          input: a.input,
          schedule: a.result.schedule,
          lastRebalance: { before: a.before, beforeInput: s.state.input, result: a.result, explanation: null },
        },
        { undoInput: s.state.input },
      );
    case 'REBALANCE_EXPLAINED':
      if (!s.state?.lastRebalance) return s;
      return edited(s, { ...s.state, lastRebalance: { ...s.state.lastRebalance, explanation: a.explanation } });
    case 'REBALANCE_ACCEPTED':
      if (!s.state?.lastRebalance) return s;
      return edited(
        s,
        { ...s.state, lastRebalance: null },
        { undoInput: null, acceptedRevision: s.mode === 'signedIn' ? s.revision + 1 : null },
      );
    case 'REBALANCE_UNDONE': {
      const input = s.undoInput ?? s.state?.lastRebalance?.beforeInput;
      if (!s.state?.lastRebalance || !input) return s;
      return edited(
        s,
        { ...s.state, input, schedule: s.state.lastRebalance.before, lastRebalance: null },
        { undoInput: null },
      );
    }

    case 'DATA_DELETED':
      return { ...s, state: null, revision: 0, savedRevision: 0, saveStatus: 'idle', saveError: null, acceptedRevision: null, undoInput: null };

    case 'SAVE_STARTED':
      return { ...s, saveStatus: 'saving', saveError: null };
    case 'SAVE_SUCCEEDED': {
      const savedRevision = Math.max(s.savedRevision, a.revision);
      return {
        ...s,
        savedRevision,
        saveStatus: savedRevision >= s.revision ? 'saved' : 'pending',
        acceptedRevision: s.acceptedRevision !== null && s.acceptedRevision <= a.revision ? null : s.acceptedRevision,
      };
    }
    case 'SAVE_FAILED':
      return { ...s, saveStatus: 'error', saveError: a.message };
    case 'SAVE_RETRY':
      return s.revision > s.savedRevision ? { ...s, saveStatus: 'pending', saveError: null } : s;
  }
}

// ---------- selectors ----------

/**
 * Undo needs the input from before the rebalance: in memory, or saved with the change (so it still
 * works after a reload). Changes saved before `beforeInput` existed can only be accepted.
 */
export function canUndo(s: AppStoreState): boolean {
  return !!s.state?.lastRebalance && (s.undoInput !== null || !!s.state.lastRebalance.beforeInput);
}

/** Whether the provider should save now. Never in demo or anonymous mode. */
export function shouldSave(s: AppStoreState): boolean {
  return s.mode === 'signedIn' && s.state !== null && s.revision > s.savedRevision && s.saveStatus === 'pending';
}
