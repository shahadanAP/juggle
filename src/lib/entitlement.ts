import { useEffect, useSyncExternalStore } from 'react';
import { hasVoice, OPEN, PLANS, type PlanStatus } from '../logic/credits';
import { getPlan } from './api';
import { CREDITS_EVENT, setAiLocked } from './aiLock';
import { useApp } from './appState';

const FREE: PlanStatus = { plan: 'free', credits: 0, used: 0, renewsOn: null, dev: false };

export interface Entitlement extends PlanStatus {
  /** 'loading' until the server has said; 'error' when it couldn't (shown as Free until it can). */
  status: 'loading' | 'ready' | 'error';
  /** Jot, voice, every AI reader and the study tools. */
  ai: boolean;
  /** Voice calls with Jot (Plus and Max). Shown until the plan is known; the server decides. */
  voice: boolean;
  left: number | null;
}

const view = (p: PlanStatus, status: Entitlement['status']): Entitlement => ({ ...p, status, ai: OPEN.everyone || p.plan !== 'free', voice: OPEN.everyone || status === 'loading' || hasVoice(p.plan), left: p.credits === null ? null : Math.max(0, p.credits - p.used) });
const LOADING = view(FREE, 'loading');

let current: Entitlement = LOADING;
let owner: string | null | undefined;
const listeners = new Set<() => void>();

function set(next: Entitlement) {
  current = next;
  setAiLocked(next.status !== 'loading' && !next.ai);
  listeners.forEach((l) => l());
}

/** Shows what the server just answered (the developer section changes the plan itself). */
export const applyPlan = (p: PlanStatus) => set(view(p, 'ready'));

export async function refreshPlan(): Promise<void> {
  const asked = owner;
  if (!asked) return;
  try {
    const p = await getPlan();
    const known = p && (p.plan === 'free' || p.plan === 'dev' || p.plan in PLANS);
    if (asked === owner) set(known ? view(p, 'ready') : view(FREE, 'error'));
  } catch {
    // Keep what is known; a plan never heard of stays Free until the server answers.
    if (asked === owner && current.status === 'loading') set(view(FREE, 'error'));
  }
}

/** Mounted once: follows the signed-in account and refreshes after each AI use. */
export function EntitlementLoader(): null {
  const { ready, user } = useApp();
  const id = ready ? (user?.id ?? null) : undefined;
  useEffect(() => {
    if (id === undefined || id === owner) return;
    owner = id;
    set(id ? LOADING : view(FREE, 'ready'));
    void refreshPlan();
  }, [id]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refreshPlan(), 800);
    };
    const back = () => document.visibilityState === 'visible' && current.status === 'error' && later();
    window.addEventListener(CREDITS_EVENT, later);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CREDITS_EVENT, later);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);
  return null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useEntitlement = (): Entitlement => useSyncExternalStore(subscribe, () => current, () => LOADING);

/** Tests only. */
export function __setEntitlement(p: Partial<PlanStatus>, status: Entitlement['status'] = 'ready'): void {
  set(view({ ...FREE, ...p }, status));
}
