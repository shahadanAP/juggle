/**
 * Saving and loading the student's data in Supabase (`user_state`), export, delete, and analytics.
 * Every function copes with `supabase === null` (demo builds or local dev without a .env).
 * Screens normally don't call these directly: `useApp()` handles loading and debounced saving.
 */
import type { UserState } from '../types';
import { supabase } from './supabase';

/** Thrown by loadState / saveState / deleteMyData. `message` is plain and safe to show. */
export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.user.id ?? null;
}

function looksLikeUserState(v: unknown): v is UserState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  const input = s.input as Record<string, unknown> | undefined;
  return typeof input === 'object' && input !== null && typeof input.semesterStart === 'string';
}

/**
 * Loads the signed-in user's saved state. Resolves `null` when there is no Supabase, no session,
 * or no saved row yet (a new account). Throws StoreError when the request fails.
 */
export async function loadState(): Promise<UserState | null> {
  if (!supabase) return null;
  const userId = await currentUserId();
  if (!userId) return null;
  const { data, error } = await supabase.from('user_state').select('state').eq('user_id', userId).maybeSingle();
  if (error) throw new StoreError("Couldn't load your plan. Check your connection and try again.");
  const state: unknown = data?.state ?? null;
  if (state === null) return null;
  if (!looksLikeUserState(state)) {
    throw new StoreError('Your saved plan looks damaged. Export it from Settings and contact the team.');
  }
  return state;
}

/** Upserts the user's state. Throws StoreError (plain message) if it can't save. */
export async function saveState(state: UserState): Promise<void> {
  if (!supabase) throw new StoreError('Saving is not available in this build.');
  const userId = await currentUserId();
  if (!userId) throw new StoreError('You are signed out, so this change was not saved. Sign in again to save.');
  const { error } = await supabase
    .from('user_state')
    .upsert({ user_id: userId, state, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw new StoreError("Couldn't save your latest change. Your data is still here; try again.");
}

/**
 * Deletes the user's saved plan (their `user_state` row).
 * Note: `events` and `usage_counters` rows can't be deleted from the browser (RLS allows insert/read
 * only), so a full wipe needs a server endpoint. See the report / README.
 */
export async function deleteMyData(): Promise<void> {
  if (!supabase) return;
  const userId = await currentUserId();
  if (!userId) return;
  const { error } = await supabase.from('user_state').delete().eq('user_id', userId);
  if (error) throw new StoreError("Couldn't delete your data. Nothing was removed; try again.");
}

/** The JSON document a student downloads from Settings. */
export function buildExport(
  state: UserState,
  exportedAt: string = new Date().toISOString(),
  thisDevice: Record<string, unknown> = {},
) {
  const doc = { app: 'Juggle', version: 1, exportedAt, state };
  return Object.keys(thisDevice).length > 0 ? { ...doc, thisDevice } : doc;
}

/** Downloads the state as `juggle-export-YYYY-MM-DD.json`. Works without Supabase. */
export function exportMyData(state: UserState, thisDevice: Record<string, unknown> = {}): void {
  const doc = buildExport(state, undefined, thisDevice);
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `juggle-export-${doc.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---------- Analytics ----------

let trackingEnabled = false;

/** Called by the app provider: tracking is on only for signed-in (non-demo) users. */
export function setTrackingEnabled(enabled: boolean): void {
  trackingEnabled = enabled;
}

/**
 * Records an analytics event (PRD Appendix L) for the signed-in user.
 * NEVER throws or rejects. No-op in demo mode, when signed out, or without Supabase.
 * Don't put personal text (names, notes, documents) in `props`.
 */
export async function track(name: string, props?: Record<string, unknown>): Promise<void> {
  try {
    if (!trackingEnabled || !supabase) return;
    const userId = await currentUserId();
    if (!userId) return;
    await supabase.from('events').insert({ user_id: userId, name, props: props ?? null });
  } catch {
    // Analytics must never break the app.
  }
}
