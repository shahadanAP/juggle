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
    void getExtensionStatus().then((status) => {
      if (live) setExt(status ? { kind: 'there', status } : { kind: 'absent' });
    });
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
    const asked = await askExtensionToRead();
    if (!asked) {
      setWaiting(false);
      setExt({ kind: 'absent' });
      return null;
    }
    const until = Date.now() + WAIT_MS;
    let sawReading = false;
    while (!cancelled.current && Date.now() < until) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (cancelled.current) break;
      const status = await getExtensionStatus();
      if (!status) continue;
      setExt({ kind: 'there', status });
      if (status.reading) sawReading = true;
      const fresh = status.snapshot && status.snapshot.readAt !== before;
      if (!status.reading && fresh) {
        setWaiting(false);
        return status.snapshot;
      }
      // It tried and failed (signed out, say): stop waiting and show why.
      if (!status.reading && sawReading && status.error) break;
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
