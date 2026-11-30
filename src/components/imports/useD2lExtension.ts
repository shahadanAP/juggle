import { useEffect, useRef, useState } from 'react';
import { askExtensionToRead, getExtensionStatus, setExtensionMarks, type ExtensionStatus } from '../../lib/d2l/extension';
import type { D2lSnapshot } from '../../types';

const POLL_MS = 1500;
const WAIT_MS = 60_000;

export type Ext = { kind: 'checking' } | { kind: 'absent' } | { kind: 'there'; status: ExtensionStatus };

/**
 * The last status any screen got from the extension. A screen opened next (setup right after
 * "First, connect D2L") starts with it instead of "checking", so it has the courses at once.
 */
let lastStatus: ExtensionStatus | null = null;

/** What the extension last reported on this page load, or null. */
export function lastExtensionStatus(): ExtensionStatus | null {
  return lastStatus;
}

/** Test-only: forget the remembered status. */
export function resetExtensionStatusForTests(): void {
  lastStatus = null;
}

async function checkStatus(): Promise<ExtensionStatus | null> {
  const status = await getExtensionStatus();
  if (status) lastStatus = status;
  return status;
}

/**
 * Is the Juggle extension there, what did it last read, and "read again now" (waits for the new read).
 * With `watch`, it keeps checking until there is a read, and checks again the moment the student
 * comes back to this tab, so a read done in a D2L tab shows up by itself within a second or two.
 */
export function useD2lExtension({ watch = false }: { watch?: boolean } = {}) {
  const [ext, setExt] = useState<Ext>(() => (lastStatus ? { kind: 'there', status: lastStatus } : { kind: 'checking' }));
  const [waiting, setWaiting] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      let status = await checkStatus();
      if (!live) return;
      setExt(status ? { kind: 'there', status } : { kind: 'absent' });
      // A read already running (D2L just opened): follow it until it's done.
      const until = Date.now() + WAIT_MS;
      while (live && status?.reading && Date.now() < until) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        const next = await checkStatus();
        if (!live || !next) break;
        status = next;
        setExt({ kind: 'there', status });
      }
    })();
    return () => {
      live = false;
      cancelled.current = true;
    };
  }, []);

  // Watching: until the extension has a read, ask again every 1.5 s while this tab is shown, and
  // straight away when the student switches back to it (they read D2L in another tab).
  const hasRead = ext.kind === 'there' && !!ext.status.snapshot && !ext.status.reading;
  useEffect(() => {
    if (!watch || hasRead) return;
    let live = true;
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const status = await checkStatus();
        if (!live) return;
        setExt((prev) => (status ? { kind: 'there', status } : prev.kind === 'there' ? prev : { kind: 'absent' }));
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void check(), POLL_MS);
    const onShow = () => void check();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [watch, hasRead]);

  /** Asks for a fresh read and waits for it. Resolves with the new snapshot, or null. */
  async function readNow(): Promise<D2lSnapshot | null> {
    const before = ext.kind === 'there' ? (ext.status.snapshot?.readAt ?? null) : null;
    cancelled.current = false;
    setTimedOut(false);
    setWaiting(true);
    const askedAt = Date.now() - 1000;
    const asked = await askExtensionToRead();
    if (!asked) {
      setWaiting(false);
      setExt({ kind: 'absent' });
      return null;
    }
    const until = Date.now() + WAIT_MS;
    while (!cancelled.current && Date.now() < until) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (cancelled.current) break;
      const status = await checkStatus();
      if (!status) continue;
      setExt({ kind: 'there', status });
      // With marks on, a read that began before they were turned on (so has none) isn't the one to wait for.
      const fresh = status.snapshot && status.snapshot.readAt !== before && !(status.marks && !status.snapshot.grades);
      if (!status.reading && fresh) {
        setWaiting(false);
        return status.snapshot;
      }
      // A read that started after we asked finished without a new snapshot: it failed (signed
      // out, say). Stop waiting and show why.
      if (!status.reading && status.error && (status.triedAt ?? 0) >= askedAt) break;
    }
    setWaiting(false);
    if (!cancelled.current && Date.now() >= until) setTimedOut(true);
    return null;
  }

  function cancel() {
    cancelled.current = true;
    setWaiting(false);
  }

  /** Turns reading marks on or off. Doesn't read; call `readNow` after turning it on. */
  async function setMarks(on: boolean): Promise<boolean> {
    if (!(await setExtensionMarks(on))) return false;
    const status = await checkStatus();
    if (status) setExt({ kind: 'there', status });
    return true;
  }

  return { ext, waiting, timedOut, readNow, cancel, setMarks };
}
