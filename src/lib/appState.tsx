/**
 * App-wide state: auth, the student's UserState, demo mode, saving, and rebalance + undo.
 * Screens use `useApp()`; they never call Supabase or store.ts directly.
 * See src/lib/README.md for usage.
 */
import type { Session, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { rebuildPlan } from '../components/pipeline/planRebuild';
import { autoSyncGoogle, cancelGoogleSync } from '../components/settings/googleSync';
import type { ChangeEvent, ExplainResponse, ISODateTime, PlannerInput, RebalanceResult, ScheduleResult, UserState } from '../types';
import {
  appReducer,
  canUndo as selectCanUndo,
  initialAppState,
  newUserState,
  shouldSave,
  type AppAction,
  type AppMode,
  type AppStoreState,
  type DemoStatus,
  type SaveStatus,
} from './appReducer';
import { withBlockWeeks } from './blockWeek';
import { withoutDuplicateItems } from './duplicates';
import { loadDemoInput } from './demo';
import { buildPlanSchedule, engineReady, rebalance, reportPreviewUse } from './engine';
import { nowIso } from './format';
import { loadStudyMethod } from './studyPrefs';
import { clearLocal, exportLocal } from './localData';
import { deleteMyData, exportMyData, flushEvents, forgetSavedState, loadState, saveState, setTrackingEnabled, track } from './store';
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

/** The plan with intensive courses held to Block Week and its future study re-placed, or null if none changed. */
export function withBlockWeekPlan(state: UserState, now: ISODateTime): UserState | null {
  const input = withBlockWeeks(state.input);
  if (input === state.input) return null;
  const { schedule } = rebuildPlan(input, state.schedule, now, { release: () => true });
  return { ...state, input, schedule };
}

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * The provider's store lives outside React state, so `useApp()` can re-render a component only when a
 * field it actually reads changes: a component that only uses actions never re-renders, and a
 * save-status change doesn't re-render screens that don't show it. Actions are created once.
 */
interface AppStore {
  getState(): AppStoreState;
  getValue(): AppContextValue;
  subscribe(listener: () => void): () => void;
  /** Starts the auth check and listener. Returns the cleanup. */
  startAuth(): () => void;
  flushSave(): Promise<void>;
}

function createAppStore(): AppStore {
  let store: AppStoreState = initialAppState;
  const listeners = new Set<() => void>();
  let saving = false;

  // Applied right away, so an action called right after another (in the same handler) sees its result.
  const dispatch = (a: AppAction) => {
    const next = appReducer(store, a);
    if (next === store) return;
    store = next;
    for (const l of [...listeners]) l();
  };

  const load = async () => {
    dispatch({ type: 'STATE_LOADING' });
    let loaded: UserState | null;
    try {
      loaded = await loadState();
    } catch (err) {
      dispatch({ type: 'STATE_LOAD_FAILED', message: message(err, "Couldn't load your plan. Try again.") });
      return;
    }
    dispatch({ type: 'STATE_LOADED', state: loaded });
    // Marking a deadline done once added a second copy of it: keep the latest of each.
    const single = loaded ? withoutDuplicateItems(loaded.input) : null;
    if (loaded && single && single !== loaded.input) {
      loaded = { ...loaded, input: single, schedule: rebuildPlan(single, loaded.schedule, nowIso(), { release: (b) => !b.pinned }).schedule };
      const repaired = loaded;
      dispatch({ type: 'STATE_TRANSFORMED', fn: () => repaired });
    }
    // Plans saved before Block Week was understood: hold those courses to their week and re-place
    // the study time they were crowding out. Saved like any other change.
    const fixed = loaded ? withBlockWeekPlan(loaded, nowIso()) : null;
    if (fixed) dispatch({ type: 'STATE_TRANSFORMED', fn: () => fixed });
  };

  const flushSave = async (): Promise<void> => {
    const cur = store;
    if (saving || !shouldSave(cur) || !cur.state) return;
    saving = true;
    const revision = cur.revision;
    dispatch({ type: 'SAVE_STARTED' });
    try {
      await saveState(cur.state);
      dispatch({ type: 'SAVE_SUCCEEDED', revision });
      // An accepted rebalance is now on the server, so a connected Google Calendar can be updated.
      // Fire and forget: it never throws and Accept never waits for it.
      const uid = cur.session?.user.id ?? null;
      if (cur.acceptedRevision !== null && uid && store.session?.user.id === uid) autoSyncGoogle(uid);
    } catch (err) {
      dispatch({ type: 'SAVE_FAILED', message: message(err, "Couldn't save your latest change. Try again.") });
    } finally {
      saving = false;
    }
    // A change made during that save while the tab is hidden (maybe closing): save it now, not after the debounce.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && shouldSave(store)) void flushSave();
  };

  const startAuth = () => {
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
              forgetSavedState();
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
        const cur = store;
        if (cancelled || !cur.ready) return;
        if (!session) {
          // Signed out elsewhere (another tab, or the session ended): this device's copy goes too.
          if (cur.session) {
            forgetSavedState();
            dispatch({ type: 'SIGNED_OUT' });
          }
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
  };

  const actions = {
    async startDemo(): Promise<boolean> {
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
    },
    exitDemo(): void {
      dispatch({ type: 'DEMO_EXITED' });
    },
    async signOut(): Promise<void> {
      const cur = store;
      if (cur.mode === 'demo' && !cur.session) {
        dispatch({ type: 'DEMO_EXITED' });
        return;
      }
      await flushSave();
      await flushEvents(); // while the session can still send them
      cancelGoogleSync();
      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch {
          // Signed out locally even if the network call failed.
        }
      }
      forgetSavedState();
      dispatch({ type: 'SIGNED_OUT' });
    },
    reloadState: load,
    createPlan(input: PlannerInput, schedule: ScheduleResult | null = null): void {
      dispatch({ type: 'PLAN_CREATED', state: newUserState(input, schedule) });
      void track('plan_created', { courses: input.courses.length, goals: input.goals.length });
    },
    updateInput(fn: (input: PlannerInput) => PlannerInput): void {
      dispatch({ type: 'INPUT_TRANSFORMED', fn });
    },
    updateState(fn: (state: UserState) => UserState): void {
      dispatch({ type: 'STATE_TRANSFORMED', fn });
    },
    setSchedule(schedule: ScheduleResult | null): void {
      dispatch({ type: 'SCHEDULE_SET', schedule });
    },
    applyRebalance(change: ChangeEvent, now: ISODateTime = nowIso()): RebalanceResult {
      const cur = store.state;
      if (!cur) throw new Error('There is no plan to rebalance yet.');
      const before = cur.schedule ?? buildPlanSchedule(cur.input, { from: now });
      const { input, result } = rebalance(cur.input, before, change, now);
      dispatch({ type: 'REBALANCE_APPLIED', before, input, result });
      void track('rebalance_applied', { change: change.type, moved: result.diff.moved.length });
      return result;
    },
    setRebalanceExplanation(explanation: ExplainResponse): void {
      dispatch({ type: 'REBALANCE_EXPLAINED', explanation });
    },
    acceptRebalance(): void {
      dispatch({ type: 'REBALANCE_ACCEPTED' });
      void track('rebalance_accepted');
    },
    undoRebalance(): void {
      dispatch({ type: 'REBALANCE_UNDONE' });
      void track('rebalance_undone');
    },
    retrySave(): void {
      dispatch({ type: 'SAVE_RETRY' });
    },
    async deleteData(): Promise<void> {
      await deleteMyData();
      cancelGoogleSync();
      clearLocal(store.session?.user.id ?? null);
      dispatch({ type: 'DATA_DELETED' });
    },
    exportData(): void {
      const cur = store.state;
      if (!cur) return;
      const { mode, session } = store;
      exportMyData(cur, mode === 'signedIn' ? exportLocal(session?.user.id ?? null) : {});
      void track('data_exported');
    },
  };

  let value: AppContextValue | null = null;
  let valueFor: AppStoreState | null = null;
  const getValue = (): AppContextValue => {
    if (value && valueFor === store) return value;
    const s = store;
    let user = s.session?.user ?? null;
    // A token refresh brings a new but identical user object: keep the old one, so effects keyed on `user` don't re-run.
    const prev = value?.user ?? null;
    if (user && prev && user !== prev && user.id === prev.id && JSON.stringify(user) === JSON.stringify(prev)) user = prev;
    value = {
      mode: s.mode,
      ready: s.ready,
      session: s.session,
      user,
      authAvailable: supabase !== null,
      state: s.state,
      hasPlan: s.state !== null,
      stateLoading: s.stateLoading,
      loadError: s.loadError,
      saveStatus: s.saveStatus,
      saveError: s.saveError,
      demoStatus: s.demoStatus,
      canUndo: selectCanUndo(s),
      ...actions,
    };
    valueFor = s;
    return value;
  };

  return {
    getState: () => store,
    getValue,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startAuth,
    flushSave,
  };
}

const AppContext = createContext<AppStore | null>(null);

/** Provides `useApp()` to the tree. Wrap the whole app once (App.tsx does). */
export function AppProvider({ children }: { children: ReactNode }) {
  const [app] = useState(createAppStore);
  const store = useSyncExternalStore(app.subscribe, app.getState, app.getState);

  // Auth: initial session, then sign-in / sign-out events.
  useEffect(() => app.startAuth(), [app]);

  // Analytics only for signed-in users, never in the demo.
  useEffect(() => {
    setTrackingEnabled(store.mode === 'signedIn');
  }, [store.mode]);

  // Debounced saving (signed-in only).
  useEffect(() => {
    if (!shouldSave(store)) return;
    const t = setTimeout(() => void app.flushSave(), SAVE_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [store, app]);

  // Save right away when the tab is hidden (phone lock, app switch) or closed (pagehide also covers
  // browsers that skip visibilitychange on close).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      void app.flushSave();
      void flushEvents();
    };
    const onPageHide = () => {
      void app.flushSave();
      void flushEvents();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [app]);

  // A Google Calendar sync belongs to one account: stop it when that account signs out or changes.
  const sessionUserId = store.session?.user.id ?? null;
  useEffect(() => cancelGoogleSync, [sessionUserId]);
  // Each account keeps its own study method.
  useEffect(() => loadStudyMethod(sessionUserId), [sessionUserId]);

  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}

type Fields = Record<PropertyKey, unknown>;

/**
 * One component's subscription for `useApp()`. It remembers which fields the component has read (in
 * render, effects or handlers) and only re-renders it when one of those changes. Reads always return
 * the latest value, so a kept `useApp()` object is never stale.
 */
function createReader(app: AppStore) {
  const used = new Set<PropertyKey>();
  let seen: AppContextValue | null = null;
  let version = 0;
  let proxy: AppContextValue | null = null;
  let proxyVersion = -1;

  const getSnapshot = (): number => {
    const next = app.getValue();
    if (next !== seen) {
      if (seen === null) version++;
      else {
        const prev = seen as unknown as Fields;
        const now = next as unknown as Fields;
        for (const k of used) {
          if (!Object.is(prev[k], now[k])) {
            version++;
            break;
          }
        }
      }
      seen = next;
    }
    return version;
  };

  const handler: ProxyHandler<AppContextValue> = {
    get(_t, k) {
      used.add(k);
      return (app.getValue() as unknown as Fields)[k];
    },
    has(_t, k) {
      return k in app.getValue();
    },
    ownKeys() {
      // Spreading or listing the keys reads everything.
      const keys = Reflect.ownKeys(app.getValue());
      for (const k of keys) used.add(k);
      return keys;
    },
    getOwnPropertyDescriptor(_t, k) {
      const v = app.getValue() as unknown as Fields;
      if (!(k in v)) return undefined;
      used.add(k);
      return { value: v[k], writable: false, enumerable: true, configurable: true };
    },
    set() {
      return false;
    },
  };

  // A new object whenever something this component uses changed, like a fresh context value.
  const read = (v: number): AppContextValue => {
    if (proxy === null || proxyVersion !== v) {
      proxy = new Proxy({} as AppContextValue, handler);
      proxyVersion = v;
    }
    return proxy;
  };

  return { getSnapshot, subscribe: app.subscribe, read };
}

/** React key for screens with their own drafts or undo: changes with the account and when the demo starts or ends. */
export function usePlanKey(): string {
  const { mode, user } = useApp();
  return mode === 'signedIn' ? (user?.id ?? 'signedIn') : mode;
}

/** Access app state and actions. Must be used inside <AppProvider>. */
export function useApp(): AppContextValue {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp() must be used inside <AppProvider>.');
  const reader = useMemo(() => createReader(app), [app]);
  const version = useSyncExternalStore(reader.subscribe, reader.getSnapshot, reader.getSnapshot);
  return reader.read(version);
}
