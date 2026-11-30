/**
 * Getting a new version to people who already have Juggle open or cached. The service worker serves
 * the cached app first and swaps in a new version behind it, so without this a returning student kept
 * seeing the old one after every deploy. A page that has just opened reloads by itself; one that is
 * being used shows "A new version is ready" instead, so nothing being typed is lost.
 */
import { useSyncExternalStore } from 'react';

/** A page this fresh, not yet touched, can reload without anyone noticing. */
const FRESH_MS = 30_000;
const CHECK_EVERY_MS = 5 * 60_000;
const RELOADED = 'juggle:update-reload';

let ready = false;
const listeners = new Set<() => void>();

function reloadedJustNow(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) || 0) < 20_000) return true;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    return false;
  } catch {
    return true; // no way to stop a loop: ask instead
  }
}

/** Starts watching. Call once, at start-up. `reload` is replaceable for tests. */
export function watchForUpdates(reload: () => void = () => location.reload()): void {
  const sw = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
  if (!sw) return;
  const opened = Date.now();
  let touched = false;
  const touch = () => {
    touched = true;
  };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, touch, { once: true, passive: true, capture: true });

  // No controller yet means this is the first visit: the first worker taking over isn't an update.
  let hadWorker = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadWorker) {
      hadWorker = true;
      return;
    }
    if (!touched && Date.now() - opened < FRESH_MS && !reloadedJustNow()) {
      reload();
      return;
    }
    ready = true;
    for (const l of [...listeners]) l();
  });

  // A tab left open for days: look again when the student comes back to it, and now and then.
  let checked = opened;
  const check = () => {
    if (document.visibilityState === 'hidden' || Date.now() - checked < CHECK_EVERY_MS) return;
    checked = Date.now();
    void sw.getRegistration().then((r) => r?.update()).catch(() => {});
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setInterval(check, CHECK_EVERY_MS);
}

/** True once a newer version is ready and this page should be refreshed to show it. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ready,
    () => false,
  );
}
