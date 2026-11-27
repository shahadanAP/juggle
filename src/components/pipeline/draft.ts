import { useCallback, useEffect, useRef, useState } from 'react';
import { draftMessage } from '../../lib/api';
import type { DraftRequest, DraftResponse } from '../../types';

/** How long to wait for an AI draft before using the template. */
export const DRAFT_TIMEOUT_MS = 8_000;

export interface DraftState {
  status: 'idle' | 'writing' | 'ready';
  /** The latest finished draft (kept while a new one is being written). */
  draft: DraftResponse | null;
  /** Bumps with every finished draft, so an editor can switch to it. */
  version: number;
}

export interface DraftTemplate {
  subject?: string;
  body: string;
}

/** A usable draft, or null when the response is empty or malformed. */
function clean(res: DraftResponse): DraftResponse | null {
  const body = typeof res?.body === 'string' ? res.body.trim() : '';
  if (!body) return null;
  const subject = typeof res.subject === 'string' ? res.subject.trim() : '';
  return { body, source: res.source === 'template' ? 'template' : 'llm', ...(subject ? { subject } : {}) };
}

/**
 * Writes a draft with AI and falls back to a template when it is slow, fails or comes back empty.
 * One request at a time: a newer one (or leaving the page) cancels the old one.
 */
export function useDraft() {
  const [state, setState] = useState<DraftState>({ status: 'idle', draft: null, version: 0 });
  const running = useRef<{ controller: AbortController; template: DraftTemplate } | null>(null);

  useEffect(
    () => () => {
      running.current?.controller.abort();
      running.current = null;
    },
    [],
  );

  const finish = useCallback((draft: DraftResponse) => {
    running.current = null;
    setState((s) => ({ status: 'ready', draft, version: s.version + 1 }));
  }, []);

  const write = useCallback(
    (req: DraftRequest, template: DraftTemplate) => {
      running.current?.controller.abort();
      const job = { controller: new AbortController(), template };
      running.current = job;
      setState((s) => ({ ...s, status: 'writing' }));
      draftMessage(req, { signal: job.controller.signal, timeoutMs: DRAFT_TIMEOUT_MS }).then(
        (res) => {
          if (running.current === job) finish(clean(res) ?? { ...template, source: 'template' });
        },
        () => {
          if (running.current === job) finish({ ...template, source: 'template' });
        },
      );
    },
    [finish],
  );

  /** Stop waiting and use the template now. */
  const skipToTemplate = useCallback(() => {
    const job = running.current;
    if (!job) return;
    job.controller.abort();
    finish({ ...job.template, source: 'template' });
  }, [finish]);

  return { ...state, write, skipToTemplate };
}
