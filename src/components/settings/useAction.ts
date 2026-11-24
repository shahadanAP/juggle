import { useCallback, useEffect, useRef, useState } from 'react';
import { isApiError } from '../../lib/api';

export type ErrorTexts = Partial<Record<string, string>>;

/** Thrown inside an action when the server's answer can't be used. The message is shown as-is. */
export class UnusableAnswer extends Error {}

/** A calm message for a failed call. 404s and odd responses mean the feature isn't live yet. */
export function calmError(err: unknown, overrides: ErrorTexts = {}): string {
  if (err instanceof UnusableAnswer) return err.message;
  if (isApiError(err)) {
    const own = overrides[err.code];
    if (own) return own;
    if (err.code === 'not_found' || err.code === 'bad_response') {
      return "This isn't available right now. Try again later.";
    }
    return err.message;
  }
  return 'Something went wrong. Try again in a minute.';
}

export interface Action {
  /** Name of the call in progress, or null. */
  busy: string | null;
  error: string | null;
  setError(message: string | null): void;
  /**
   * Runs one call at a time (repeat taps are ignored). After unmount the signal is aborted and
   * `onDone` is skipped. A call that creates or turns off something on the server shouldn't use the
   * signal (the server may already have done it): do its device bookkeeping inside `call` instead.
   */
  run<T>(
    name: string,
    call: (signal: AbortSignal) => Promise<T>,
    onDone: (value: T) => void,
    errors?: ErrorTexts,
  ): Promise<void>;
}

export function useAction(): Action {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );

  const run = useCallback(async function run<T>(
    name: string,
    call: (signal: AbortSignal) => Promise<T>,
    onDone: (value: T) => void,
    errors?: ErrorTexts,
  ) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(name);
    setError(null);
    try {
      const value = await call(controller.signal);
      if (!controller.signal.aborted) onDone(value);
    } catch (err) {
      if (!controller.signal.aborted) setError(calmError(err, errors));
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(null);
      }
    }
  }, []);

  return { busy, error, setError, run };
}
