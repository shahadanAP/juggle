/**
 * App-wide state: auth, the student's UserState, demo mode, saving, and rebalance + undo.
 * Screens use `useApp()`; they never call Supabase or store.ts directly.
 * See src/lib/README.md for usage.
 */
import type { Session, User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { autoSyncGoogle, cancelGoogleSync } from '../components/settings/googleSync';
import type { ChangeEvent, ExplainResponse, ISODateTime, PlannerInput, RebalanceResult, ScheduleResult, UserState } from '../types';
import {
  appReducer,
  canUndo as selectCanUndo,
  initialAppState,
  newUserState,
  shouldSave,
  type AppMode,
  type AppStoreState,
  type DemoStatus,
  type SaveStatus,
} from './appReducer';
import { loadDemoInput } from './demo';
import { buildPlanSchedule, engineReady, rebalance, reportPreviewUse } from './engine';
import { nowIso } from './format';
import { loadStudyMethod } from './studyPrefs';
import { clearLocal, exportLocal } from './localData';
import { deleteMyData, exportMyData, loadState, saveState, setTrackingEnabled, track } from './store';
import { supabase } from './supabase';

export type { AppMode, DemoStatus, SaveStatus } from './appReducer';

const SAVE_DEBOUNCE_MS = 800;

export interface AppContextValue {
  // ----- status -----
  /** 'anonymous' (no account), 'demo' (Priya's data, never saved) or 'signedIn'. */
  mode: AppMode;
  /** False until the first auth check has finished: show a LoadingState until then. */
  ready: boolean;
  session: Session | null;
  user: User | null;
  /** False when this build has no Supabase config (sign-in and saving are off; demo works). */
  authAvailable: boolean;
  /** The student's data, or null when there's no plan yet. */
  state: UserState | null;
  hasPlan: boolean;
  stateLoading: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  demoStatus: DemoStatus;
  /** True while Undo can restore the exact pre-rebalance schedule and input. */
  canUndo: boolean;

  // ----- actions -----
  /** Loads Priya's semester into memory only. Resolves false if the demo isn't available. */
  startDemo(): Promise<boolean>;
  exitDemo(): void;
  signOut(): Promise<void>;
  /** Retry loading the signed-in user's saved plan. */
  reloadState(): Promise<void>;
  /** Starts a new plan (onboarding "Build my plan"). Replaces any current state. */
  createPlan(input: PlannerInput, schedule?: ScheduleResult | null): void;
  /** Immutable, pure update of the planner input: `updateInput(i => ({ ...i, goals }))`. Safe to call several times in a row. */
  updateInput(fn: (input: PlannerInput) => PlannerInput): void;
  /** Immutable, pure update of the whole UserState (e.g. `upgradeIntentAt`, or input + schedule in one step). */
  updateState(fn: (state: UserState) => UserState): void;
  setSchedule(schedule: ScheduleResult | null): void;
  /**
   * Runs `rebalance()` for a change, applies the new input + schedule immediately and keeps the
   * old ones for Undo. Throws if the logic fails (show an ErrorState). Returns the result (diff).
   */
  applyRebalance(change: ChangeEvent, now?: ISODateTime): RebalanceResult;
  /** Stores the (streamed or template) explanation on `state.lastRebalance`. */
  setRebalanceExplanation(explanation: ExplainResponse): void;
  /** Keeps the new schedule and clears the rebalance card. */
  acceptRebalance(): void;
  /** Restores the schedule and input from before the last rebalance, exactly. */
  undoRebalance(): void;
  retrySave(): void;
  /** Deletes the saved plan from Supabase and clears local state. Throws StoreError on failure. */
  deleteData(): Promise<void>;
  /** Downloads the current state as JSON. */
  exportData(): void;
}

const AppContext = createContext<AppContextValue | null>(null);

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Provides `useApp()` to the tree. Wrap the whole app once (App.tsx does). */
export function AppProvider({ children }: { children: ReactNode }) {
  const [store, dispatch] = useReducer(appReducer, initialAppState);
  // Latest committed state for callbacks and timers (updated before other effects run).
  const latest = useRef<AppStoreState>(store);
  useLayoutEffect(() => {
    latest.current = store;
  });
  const saving = useRef(false);

  const load = useCallback(async () => {
    dispatch({ type: 'STATE_LOADING' });
    try {
      dispatch({ type: 'STATE_LOADED', state: await loadState() });
    } catch (err) {
      dispatch({ type: 'STATE_LOAD_FAILED', message: message(err, "Couldn't load your plan. Try again.") });
    }
  }, []);

  // Auth: initial session, then sign-in / sign-out events.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await engineReady();
      let session: Session | null = null;
      if (supabase) {
        try {
          session = (await supabase.auth.getSession()).data.session;
        } catch {
          session = null;
        }
        // The saved sign-in is only a local copy. Check the account still exists (it may have been
        // deleted, e.g. a database reset): if Supabase says it doesn't, sign out here and show the
        // home page. If the check can't reach Supabase (offline), keep the session.
        if (session) {
          try {
            const { error } = await supabase.auth.getUser();
            if (error && error.status !== undefined && error.status >= 400 && error.status < 500) {
              await supabase.auth.signOut({ scope: 'local' });
              session = null;
            }
          } catch {
            // Offline: keep the saved session.
          }
        }
      }
      if (cancelled) return;
      dispatch({ type: 'READY', session });
      if (session) void load();
    })();

    if (!supabase) {
      return () => {
        cancelled = true;
      };
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer: Supabase recommends not calling other auth methods inside this callback.
      setTimeout(() => {
        const cur = latest.current;
        if (cancelled || !cur.ready) return;
        if (!session) {
          if (cur.session) dispatch({ type: 'SIGNED_OUT' });
          return;
        }
        if (cur.session?.user.id === session.user.id) {
          dispatch({ type: 'SESSION_UPDATED', session });
        } else {
          dispatch({ type: 'SIGNED_IN', session });
          void track('signed_in');
          void load();
        }
      }, 0);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, [load]);

  // Analytics only for signed-in users, never in the demo.
  useEffect(() => {
    setTrackingEnabled(store.mode === 'signedIn');
  }, [store.mode]);

  const flushSave = useCallback(async () => {
    const cur = latest.current;
    if (saving.current || !shouldSave(cur) || !cur.state) return;
    saving.current = true;
    const revision = cur.revision;
    dispatch({ type: 'SAVE_STARTED' });
    try {
      await saveState(cur.state);
      dispatch({ type: 'SAVE_SUCCEEDED', revision });
      // An accepted rebalance is now on the server, so a connected Google Calendar can be updated.
      // Fire and forget: it never throws and Accept never waits for it.
      const uid = cur.session?.user.id ?? null;
      if (cur.acceptedRevision !== null && uid && latest.current.session?.user.id === uid) autoSyncGoogle(uid);
    } catch (err) {
      dispatch({ type: 'SAVE_FAILED', message: message(err, "Couldn't save your latest change. Try again.") });
    } finally {
      saving.current = false;
    }
  }, []);

  // Debounced saving (signed-in only).
  useEffect(() => {
    if (!shouldSave(store)) return;
    const t = setTimeout(() => void flushSave(), SAVE_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [store, flushSave]);

  // Save right away when the tab is hidden (phone lock, app switch).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flushSave();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flushSave]);

  // A Google Calendar sync belongs to one account: stop it when that account signs out or changes.
  const sessionUserId = store.session?.user.id ?? null;
  useEffect(() => cancelGoogleSync, [sessionUserId]);
  // Each account keeps its own study method.
  useEffect(() => loadStudyMethod(sessionUserId), [sessionUserId]);

  const startDemo = useCallback(async (): Promise<boolean> => {
    dispatch({ type: 'DEMO_LOADING' });
    loadStudyMethod(null);
    try {
      const loaded = await loadDemoInput();
      if (!loaded) {
        dispatch({ type: 'DEMO_UNAVAILABLE' });
        return false;
      }
      if (loaded.source === 'preview') reportPreviewUse('demo: preview fixture');
      let schedule: ScheduleResult | null = null;
      try {
        schedule = buildPlanSchedule(loaded.input, { from: nowIso() });
      } catch {
        schedule = null; // screens show their own error state for the schedule
      }
      dispatch({ type: 'DEMO_STARTED', state: newUserState(loaded.input, schedule) });
      return true;
    } catch {
      dispatch({ type: 'DEMO_FAILED' });
      return false;
    }
  }, []);

  const exitDemo = useCallback(() => dispatch({ type: 'DEMO_EXITED' }), []);

  const signOut = useCallback(async () => {
    const cur = latest.current;
    if (cur.mode === 'demo' && !cur.session) {
      dispatch({ type: 'DEMO_EXITED' });
      return;
    }
    await flushSave();
    cancelGoogleSync();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Signed out locally even if the network call failed.
      }
    }
    dispatch({ type: 'SIGNED_OUT' });
  }, [flushSave]);

  const createPlan = useCallback((input: PlannerInput, schedule: ScheduleResult | null = null) => {
    dispatch({ type: 'PLAN_CREATED', state: newUserState(input, schedule) });
    void track('plan_created', { courses: input.courses.length, goals: input.goals.length });
  }, []);

  const updateInput = useCallback((fn: (input: PlannerInput) => PlannerInput) => {
    dispatch({ type: 'INPUT_TRANSFORMED', fn });
  }, []);

  const updateState = useCallback((fn: (state: UserState) => UserState) => {
    dispatch({ type: 'STATE_TRANSFORMED', fn });
  }, []);

  const setSchedule = useCallback((schedule: ScheduleResult | null) => {
    dispatch({ type: 'SCHEDULE_SET', schedule });
  }, []);

  const applyRebalance = useCallback((change: ChangeEvent, now: ISODateTime = nowIso()): RebalanceResult => {
    const cur = latest.current.state;
    if (!cur) throw new Error('There is no plan to rebalance yet.');
    const before = cur.schedule ?? buildPlanSchedule(cur.input, { from: now });
    const { input, result } = rebalance(cur.input, before, change, now);
    dispatch({ type: 'REBALANCE_APPLIED', before, input, result });
    void track('rebalance_applied', { change: change.type, moved: result.diff.moved.length });
    return result;
  }, []);

  const setRebalanceExplanation = useCallback((explanation: ExplainResponse) => {
    dispatch({ type: 'REBALANCE_EXPLAINED', explanation });
  }, []);

  const acceptRebalance = useCallback(() => {
    dispatch({ type: 'REBALANCE_ACCEPTED' });
    void track('rebalance_accepted');
  }, []);

  const undoRebalance = useCallback(() => {
    dispatch({ type: 'REBALANCE_UNDONE' });
    void track('rebalance_undone');
  }, []);

  const retrySave = useCallback(() => dispatch({ type: 'SAVE_RETRY' }), []);

  const deleteData = useCallback(async () => {
    await deleteMyData();
    cancelGoogleSync();
    clearLocal(latest.current.session?.user.id ?? null);
    dispatch({ type: 'DATA_DELETED' });
  }, []);

  const exportData = useCallback(() => {
    const cur = latest.current.state;
    if (!cur) return;
    const { mode, session } = latest.current;
    exportMyData(cur, mode === 'signedIn' ? exportLocal(session?.user.id ?? null) : {});
    void track('data_exported');
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      mode: store.mode,
      ready: store.ready,
      session: store.session,
      user: store.session?.user ?? null,
      authAvailable: supabase !== null,
      state: store.state,
      hasPlan: store.state !== null,
      stateLoading: store.stateLoading,
      loadError: store.loadError,
      saveStatus: store.saveStatus,
      saveError: store.saveError,
      demoStatus: store.demoStatus,
      canUndo: selectCanUndo(store),
      startDemo,
      exitDemo,
      signOut,
      reloadState: load,
      createPlan,
      updateInput,
      updateState,
      setSchedule,
      applyRebalance,
      setRebalanceExplanation,
      acceptRebalance,
      undoRebalance,
      retrySave,
      deleteData,
      exportData,
    }),
    [
      store,
      startDemo,
      exitDemo,
      signOut,
      load,
      createPlan,
      updateInput,
      updateState,
      setSchedule,
      applyRebalance,
      setRebalanceExplanation,
      acceptRebalance,
      undoRebalance,
      retrySave,
      deleteData,
      exportData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** React key for screens with their own drafts or undo: changes with the account and when the demo starts or ends. */
export function usePlanKey(): string {
  const { mode, user } = useApp();
  return mode === 'signedIn' ? (user?.id ?? 'signedIn') : mode;
}

/** Access app state and actions. Must be used inside <AppProvider>. */
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp() must be used inside <AppProvider>.');
  return ctx;
}
