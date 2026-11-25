import { useEffect, useRef, useState } from 'react';
import { isApiError } from '../../lib/api';

export type ReadResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

/**
 * One request at a time: a second call while one is running is ignored (double taps), and the
 * request is aborted on Cancel and when the screen closes. `run` resolves null when there is
 * nothing to show (ignored, cancelled or closed), so a late answer never lands.
 */
export function useRead() {
  const current = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );

  async function run<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<ReadResult<T> | null> {
    if (current.current) return null;
    const ac = new AbortController();
    current.current = ac;
    setLoading(true);
    try {
      const value = await fn(ac.signal);
      return ac.signal.aborted ? null : { ok: true, value };
    } catch (error) {
      if (ac.signal.aborted || (isApiError(error) && error.code === 'aborted')) return null;
      return { ok: false, error };
    } finally {
      if (current.current === ac) {
        current.current = null;
        setLoading(false);
      }
    }
  }

  function cancel() {
    current.current?.abort();
    current.current = null;
    setLoading(false);
  }

  return { loading, run, cancel };
}
