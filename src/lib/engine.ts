/**
 * The ONLY place screens get logic (src/logic, Abdul) and playbook (src/playbooks, Prajnya) functions.
 *
 * Every export calls the real implementation. While a teammate's function still throws
 * "not implemented…", dev builds (`import.meta.env.DEV`) fall back to the preview mock in
 * `./__preview__/mocks`, and `isUsingMocks()` turns on the small "Preview data" badge.
 * Production builds never contain the mocks: a "not implemented" error propagates, so screens
 * must show their error state.
 *
 * Call `await engineReady()` before the first call (AppProvider already does this).
 */
import * as logic from '../logic';
import { studyRules } from './studyPrefs';
import * as playbooks from '../playbooks';
import type { ISODateTime, PlanBlock, PlannerInput, ScheduleResult, ChangeEvent } from '../types';

export type { GoalTemplate, Issue } from '../playbooks/types';

type Mocks = typeof import('./__preview__/mocks') & typeof import('./__preview__/mocksLater');

/** True when `err` is a teammate's placeholder error (message starts with "not implemented"). */
export function isNotImplemented(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith('not implemented');
}

/**
 * Calls `real(...args)`; if it throws "not implemented" and `dev` is true and a mock exists,
 * returns `mock(...args)` and reports `onMock(name)`. Any other error always propagates.
 */
export function callWithFallback<A extends unknown[], R>(
  name: string,
  real: (...args: A) => R,
  mock: ((...args: A) => R) | undefined,
  args: A,
  dev: boolean,
  onMock?: (name: string) => void,
): R {
  try {
    return real(...args);
  } catch (err) {
    if (dev && mock && isNotImplemented(err)) {
      onMock?.(name);
      return mock(...args);
    }
    throw err;
  }
}

// ---------- mock loading (dev only) ----------

let mocks: Mocks | null = null;
const mocked = new Set<string>();
const listeners = new Set<() => void>();

const ready: Promise<void> = import.meta.env.DEV
  ? Promise.all([import('./__preview__/mocks'), import('./__preview__/mocksLater')])
      .then(([m, later]) => {
        mocks = { ...m, ...later };
      })
      .catch(() => {
        /* no mocks: real functions only */
      })
  : Promise.resolve();

/** Resolves once dev mocks (if any) are loaded. Instant in production. */
export function engineReady(): Promise<void> {
  return ready;
}

function markMocked(name: string) {
  if (mocked.has(name)) return;
  mocked.add(name);
  for (const fn of listeners) fn();
}

/** Records that preview data is on screen for another reason (e.g. the demo used the preview fixture). */
export function reportPreviewUse(name: string): void {
  if (import.meta.env.DEV) markMocked(name);
}

/** True once any call in this session used a preview mock (dev only). */
export function isUsingMocks(): boolean {
  return mocked.size > 0;
}

/** Names of the functions that fell back to preview mocks. */
export function mockedFunctions(): string[] {
  return [...mocked].sort();
}

/** Subscribe to mock-usage changes (for `useSyncExternalStore`). Returns an unsubscribe function. */
export function subscribeMockUsage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function wrap<A extends unknown[], R>(
  name: string,
  real: (...args: A) => R,
  mock: () => ((...args: A) => R) | undefined,
): (...args: A) => R {
  return (...args: A) => callWithFallback(name, real, mock(), args, import.meta.env.DEV, markMocked);
}

const none = () => undefined;

// ---------- src/logic (Abdul) ----------

export const weeklyCapacity = wrap('weeklyCapacity', logic.weeklyCapacity, none);
export const computeWeeklyLoad = wrap('computeWeeklyLoad', logic.computeWeeklyLoad, () => mocks?.computeWeeklyLoad);
export const buildScheduleSimple = wrap('buildScheduleSimple', logic.buildScheduleSimple, () => mocks?.buildScheduleSimple);
export const buildSchedule = wrap('buildSchedule', logic.buildSchedule, () => mocks?.buildSchedule);
const rebalanceWith = wrap('rebalance', logic.rebalance, () => mocks?.rebalance as typeof logic.rebalance | undefined);
/** Replans after a change, in the student's study method. */
export const rebalance = (...[input, current, change, now]: [PlannerInput, ScheduleResult, ChangeEvent, ISODateTime]) =>
  rebalanceWith(input, current, change, now, studyRules());
export const suggestFixes = wrap('suggestFixes', logic.suggestFixes, () => mocks?.suggestFixes);
export const updatePace = wrap('updatePace', logic.updatePace, () => mocks?.updatePace);
export const whatIf = wrap('whatIf', logic.whatIf, () => mocks?.whatIf);

/**
 * The best scheduler available: the full `buildSchedule` when it exists, otherwise the Phase 1
 * `buildScheduleSimple` (then, in dev only, the preview mock). Use this to build a plan.
 */
export function buildPlanSchedule(
  input: PlannerInput,
  opts: { from: ISODateTime; locked?: PlanBlock[]; method?: logic.StudyRules },
): ScheduleResult {
  try {
    return logic.buildSchedule(input, { method: studyRules(), ...opts });
  } catch (err) {
    if (!isNotImplemented(err)) throw err;
  }
  return buildScheduleSimple(input, opts);
}

// ---------- src/playbooks (Prajnya) ----------

export const goalTemplates = wrap('goalTemplates', playbooks.goalTemplates, () => mocks?.goalTemplates);
export const defaultProfile = wrap('defaultProfile', playbooks.defaultProfile, () => mocks?.defaultProfile);
export const emptyPlannerInput = wrap('emptyPlannerInput', playbooks.emptyPlannerInput, () => mocks?.emptyPlannerInput);
export const applyPlaybooks = wrap('applyPlaybooks', playbooks.applyPlaybooks, () => mocks?.applyPlaybooks);
export const validateInput = wrap('validateInput', playbooks.validateInput, () => mocks?.validateInput);
export const workCapMessages = wrap('workCapMessages', playbooks.workCapMessages, () => mocks?.workCapMessages);
export const toICS = wrap('toICS', playbooks.toICS, () => mocks?.toICS);
export const gradeStatus = wrap('gradeStatus', playbooks.gradeStatus, () => mocks?.gradeStatus);
export const moveStage = wrap('moveStage', playbooks.moveStage, () => mocks?.moveStage);
export const followUpsDue = wrap('followUpsDue', playbooks.followUpsDue, () => mocks?.followUpsDue);
export const parseICS = wrap('parseICS', playbooks.parseICS, () => mocks?.parseICS);
export const deliverablesFromCalendar = wrap('deliverablesFromCalendar', playbooks.deliverablesFromCalendar, () => mocks?.deliverablesFromCalendar);
export const recruitingPacks = wrap('recruitingPacks', playbooks.recruitingPacks, () => mocks?.recruitingPacks);
export const applyPack = wrap('applyPack', playbooks.applyPack, () => mocks?.applyPack);
export const retrospective = wrap('retrospective', playbooks.retrospective, () => mocks?.retrospective);
