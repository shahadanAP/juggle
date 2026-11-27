/**
 * Reading several syllabi in one go: the student picks or drops PDFs (or pastes text), and Juggle
 * reads them one after another with `extractSyllabus`, never in parallel (the free AI key and the
 * demo limit can't take a burst). Every result opens in the confirm table before it's saved.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { extractSyllabus, isApiError } from '../../lib/api';
import { track } from '../../lib/store';
import type { ExtractedSyllabus, SyllabusRequest } from '../../types';
import type { Failure } from '../imports/failure';
import { MAX_PDF_BYTES, newKey } from './model';

export type OutlineSource = { kind: 'pdf'; file: File } | { kind: 'text'; text: string };

export type OutlineStatus = 'waiting' | 'reading' | 'read' | 'failed' | 'stopped';

export interface OutlineJob {
  id: string;
  /** The file name, or "Pasted text". */
  name: string;
  /** Null for a file that failed the checks before reading (it is never sent). */
  source: OutlineSource | null;
  termHint: string;
  status: OutlineStatus;
  failure: Failure | null;
  /** A failed read that may work a second time (network, time-out, limit), not a wrong file. */
  canRetry: boolean;
  /** Key of the CourseDraft the result opened as (status 'read'). */
  draftKey: string | null;
  /** What the student did with the result, e.g. "Saved as ACCT 217" or "Discarded". */
  outcome: string | null;
}

/** One picked file or pasted text; `problem` when it can't be sent (it then shows its own error). */
export interface OutlinePick {
  name: string;
  source: OutlineSource | null;
  problem?: Failure | null;
}

export function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Why this file can't be sent to the syllabus reader, or null when it can. */
export function pdfProblem(file: Pick<File, 'name' | 'type' | 'size'>): Failure | null {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return { title: 'Not a PDF', message: 'Choose a PDF file. For a Word document or web page, paste the text instead.' };
  if (file.size > MAX_PDF_BYTES) {
    return {
      title: 'That file is too big',
      message: `That PDF is ${megabytes(file.size)}. Juggle can read files up to 3 MB. Paste the text instead, or add the course by hand.`,
    };
  }
  return null;
}

/** A picked file as a queue entry: readable, or carrying its own problem. */
export function pickFile(file: File): OutlinePick {
  const problem = pdfProblem(file);
  return { name: file.name, source: problem ? null : { kind: 'pdf', file }, problem };
}

/** A calm message for a syllabus that couldn't be read. The manual path always works. */
export function syllabusFailure(err: unknown): Failure {
  if (isApiError(err)) {
    if (err.code === 'not_found') {
      return {
        title: "Reading syllabi isn't switched on yet",
        message: 'Add the course by hand instead. It takes about 2 minutes with the syllabus open.',
      };
    }
    if (err.code === 'too_large') return { title: 'That file is too big', message: 'Try a PDF under 3 MB, paste the text, or add the course by hand.' };
    return { title: "Juggle couldn't read that syllabus", message: `${err.message} You can also add the course by hand.` };
  }
  return { title: "Juggle couldn't read that syllabus", message: 'Try again, paste the text instead, or add the course by hand.' };
}

/** Failures worth a second try: the file itself was fine. */
export function worthRetrying(err: unknown): boolean {
  return !isApiError(err) || !['not_found', 'too_large', 'bad_request', 'forbidden'].includes(err.code);
}

function syllabi(n: number): string {
  return `${n} ${n === 1 ? 'syllabus' : 'syllabi'}`;
}

/**
 * The progress line for a batch: "Reading 2 of 4: ACCT 217.pdf" while reading (counting the files
 * that are sent), then a summary such as "3 of 4 syllabi read. 1 couldn't be read." Null with no jobs.
 */
export function outlineProgress(jobs: OutlineJob[]): string | null {
  if (jobs.length === 0) return null;
  const count = (status: OutlineStatus) => jobs.filter((j) => j.status === status).length;
  const sent = jobs.filter((j) => j.source !== null);
  const at = sent.findIndex((j) => j.status === 'reading');
  if (at >= 0) return sent.length > 1 ? `Reading ${at + 1} of ${sent.length}: ${sent[at].name}` : `Reading ${sent[at].name}`;
  if (count('waiting') > 0) return `${syllabi(count('waiting'))} waiting to be read`;
  const parts = [`${count('read')} of ${syllabi(jobs.length)} read.`];
  if (count('failed') > 0) parts.push(`${count('failed')} couldn't be read.`);
  if (count('stopped') > 0) parts.push(`${count('stopped')} not read (stopped).`);
  return parts.join(' ');
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

async function requestFor(source: OutlineSource, termHint: string): Promise<SyllabusRequest> {
  return source.kind === 'pdf' ? { fileBase64: await fileToBase64(source.file), termHint } : { text: source.text, termHint };
}

const DONE: OutlineStatus[] = ['read', 'failed', 'stopped'];

export interface OutlineQueue {
  jobs: OutlineJob[];
  /** True while a syllabus is being read or waiting its turn. */
  busy: boolean;
  /** "Reading 2 of 4: ACCT 217.pdf", or a summary once done. */
  progress: string | null;
  /** Queues picked files or pasted text. Finished entries from an earlier batch are cleared first. */
  add(picks: OutlinePick[], termHint: string): void;
  /** Stops the syllabus being read and everything still waiting. */
  stop(): void;
  /** Reads a failed or stopped syllabus again (after the others in line). */
  retry(id: string): void;
  /** Records what the student did with a result in the confirm table. */
  settle(draftKey: string, outcome: string): void;
  /** Forgets finished entries. */
  clear(): void;
  /** Stops reading and forgets everything (Start over). */
  reset(): void;
}

/**
 * The reading queue. `onRead` puts a result in the confirm table and returns the new CourseDraft's
 * key. Reading stops when the component that owns the queue unmounts, so a late answer never lands.
 */
export function useOutlineQueue(onRead: (x: ExtractedSyllabus, job: OutlineJob) => string): OutlineQueue {
  const [jobs, setJobs] = useState<OutlineJob[]>([]);
  const running = useRef<{ id: string; ac: AbortController } | null>(null);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    onReadRef.current = onRead;
  });

  useEffect(
    () => () => {
      running.current?.ac.abort();
      running.current = null;
    },
    [],
  );

  // One at a time: start the next waiting job whenever nothing is being read.
  useEffect(() => {
    if (running.current) return;
    const next = jobs.find((j) => j.status === 'waiting' && j.source !== null);
    if (!next?.source) return;
    const source = next.source;
    const ac = new AbortController();
    running.current = { id: next.id, ac };
    const patch = (p: Partial<OutlineJob>) => setJobs((js) => js.map((j) => (j.id === next.id ? { ...j, ...p } : j)));
    patch({ status: 'reading' });
    void (async () => {
      try {
        const req = await requestFor(source, next.termHint);
        if (ac.signal.aborted) return;
        const result = await extractSyllabus(req, { signal: ac.signal });
        if (ac.signal.aborted) return;
        void track('syllabus_extracted', { ok: true, source: source.kind });
        patch({ status: 'read', draftKey: onReadRef.current(result, next) });
      } catch (err) {
        if (ac.signal.aborted || (isApiError(err) && err.code === 'aborted')) return;
        void track('syllabus_extracted', { ok: false, source: source.kind });
        patch({ status: 'failed', failure: syllabusFailure(err), canRetry: worthRetrying(err) });
      } finally {
        if (running.current?.ac === ac) running.current = null;
      }
    })();
  }, [jobs]);

  function add(picks: OutlinePick[], termHint: string) {
    if (picks.length === 0) return;
    const fresh = picks.map((p): OutlineJob => {
      const ok = !!p.source && !p.problem;
      return {
        id: newKey('outline'),
        name: p.name,
        source: ok ? p.source : null,
        termHint,
        status: ok ? 'waiting' : 'failed',
        failure: ok ? null : (p.problem ?? syllabusFailure(null)),
        canRetry: false,
        draftKey: null,
        outcome: null,
      };
    });
    // A result still waiting in the confirm table keeps its entry; finished ones make room.
    setJobs((js) => [...js.filter((j) => !DONE.includes(j.status) || (j.status === 'read' && j.outcome === null)), ...fresh]);
  }

  function stop() {
    running.current?.ac.abort();
    running.current = null;
    setJobs((js) => js.map((j) => (j.status === 'waiting' || j.status === 'reading' ? { ...j, status: 'stopped', canRetry: j.source !== null } : j)));
  }

  function retry(id: string) {
    setJobs((js) => {
      const job = js.find((j) => j.id === id);
      if (!job?.source || (job.status !== 'failed' && job.status !== 'stopped')) return js;
      // To the back of the line, so the order of "Reading 2 of 4" stays the order of reading.
      return [...js.filter((j) => j.id !== id), { ...job, status: 'waiting', failure: null, canRetry: false }];
    });
  }

  function settle(draftKey: string, outcome: string) {
    setJobs((js) => js.map((j) => (j.draftKey === draftKey ? { ...j, outcome } : j)));
  }

  function clear() {
    setJobs((js) => js.filter((j) => !DONE.includes(j.status) || (j.status === 'read' && j.outcome === null)));
  }

  function reset() {
    running.current?.ac.abort();
    running.current = null;
    setJobs([]);
  }

  const busy = jobs.some((j) => j.status === 'waiting' || j.status === 'reading');
  return { jobs, busy, progress: outlineProgress(jobs), add, stop, retry, settle, clear, reset };
}

/**
 * The wizard owns the queue (so reading carries on if the student opens another step) and hands it
 * to the Courses step through this context.
 */
export const OutlineQueueContext = createContext<OutlineQueue | null>(null);

export function useOutlines(): OutlineQueue {
  const queue = useContext(OutlineQueueContext);
  if (!queue) throw new Error('useOutlines() needs an OutlineQueueContext provider (OnboardingWizard).');
  return queue;
}
