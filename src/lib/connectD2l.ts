/**
 * Has this student connected D2L? Juggle asks until they have: on their first sign-in (straight into
 * "First, connect D2L") and on every sign-in after, until the extension has really read D2L.
 * "Skip for now" / "Not now" only lasts until the next sign-in.
 */
import type { LocalScope } from './localData';
import { readLocal, writeLocal } from './localData';

const CONNECTED = 'd2l:connected';
const SKIP_PREFIX = 'juggle:connectD2lSkipped:';

/** D2L has been read through the extension for this account (on this device). */
export function d2lConnected(scope: LocalScope): boolean {
  return readLocal<boolean>(scope, CONNECTED, false);
}

export function markD2lConnected(scope: LocalScope): void {
  if (scope && !d2lConnected(scope)) writeLocal(scope, CONNECTED, true);
}

/** The student said "not now" since they last signed in. */
export function skippedThisSignIn(scope: LocalScope): boolean {
  if (!scope) return false;
  try {
    return window.sessionStorage.getItem(SKIP_PREFIX + scope) === '1';
  } catch {
    return false;
  }
}

export function skipUntilNextSignIn(scope: LocalScope): void {
  if (!scope) return;
  try {
    window.sessionStorage.setItem(SKIP_PREFIX + scope, '1');
  } catch {
    // Private mode: it asks again next time, which is fine.
  }
}

const FRESH = 'juggle:freshSignIn';

/**
 * Just signed in or signed up: Home opens setup once. After that, Home is the home page (with
 * "Build my plan" and Sign out), so the student can look around and come back to setup later.
 */
export function markFreshSignIn(): void {
  try {
    window.sessionStorage.setItem(FRESH, '1');
  } catch {
    // Private mode: Home shows the home page, which still links to setup.
  }
}

export function isFreshSignIn(): boolean {
  try {
    return window.sessionStorage.getItem(FRESH) === '1';
  } catch {
    return false;
  }
}

export function clearFreshSignIn(): void {
  try {
    window.sessionStorage.removeItem(FRESH);
  } catch {
    // Nothing to clear.
  }
}

/** A fresh sign-in asks again about D2L, and opens setup once. */
export function forgetSkips(): void {
  markFreshSignIn();
  try {
    for (const key of Object.keys(window.sessionStorage)) if (key.startsWith(SKIP_PREFIX)) window.sessionStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

/** Whether to ask now: signed in, not connected, and not put off since this sign-in. */
export function shouldAskToConnect(scope: LocalScope): boolean {
  return !!scope && !d2lConnected(scope) && !skippedThisSignIn(scope);
}
