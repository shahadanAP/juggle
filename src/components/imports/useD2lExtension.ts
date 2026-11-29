import { useEffect, useRef, useState } from 'react';
import { askExtensionToRead, getExtensionStatus, type ExtensionStatus } from '../../lib/d2l/extension';
import type { D2lSnapshot } from '../../types';

const POLL_MS = 1500;
const WAIT_MS = 60_000;

export type Ext = { kind: 'checking' } | { kind: 'absent' } | { kind: 'there'; status: ExtensionStatus };

/** Is the Juggle extension there, what did it last read, and "read again now" (waits for the new read). */
export function useD2lExtension() {
  const [ext, setExt] = useState<Ext>({ kind: 'checking' });
  const [waiting, setWaiting] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      let status = await getExtensionStatus();
      if (!live) return;
      setExt(status ? { kind: 'there', status } : { kind: 'absent' });
      // A read already running (D2L just opened): follow it until it's done.
      const until = Date.now() + WAIT_MS;
      while (live && status?.reading && Date.now() < until) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        const next = await getExtensionStatus();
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
      const status = await getExtensionStatus();
      if (!status) continue;
      setExt({ kind: 'there', status });
      const fresh = status.snapshot && status.snapshot.readAt !== before;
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

  return { ext, waiting, timedOut, readNow, cancel };
}
