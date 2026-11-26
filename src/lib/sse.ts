/**
 * A small, pure server-sent events (SSE) parser plus the rules for reading
 * `/api/ai/explain` stream events. No I/O here, so it is easy to unit-test.
 */
import type { ExplainResponse } from '../types';
import { hasWellbeingFlag } from './wellbeing';

export interface SseEvent {
  event: string; // 'message' when the server sends no `event:` line
  data: string; // data lines joined with '\n'
  id?: string;
}

export interface SseParser {
  /** Feed the next decoded text chunk; returns every event completed by it. */
  push(chunk: string): SseEvent[];
  /** Call at end of stream: returns a final event if the server didn't end with a blank line. */
  flush(): SseEvent[];
}

/** Creates a stateful parser that handles events split across network chunks and CRLF/CR/LF line endings. */
export function createSseParser(): SseParser {
  let buffer = '';
  let dataLines: string[] = [];
  let eventName = '';
  let lastId: string | undefined;

  function dispatch(out: SseEvent[]) {
    if (dataLines.length > 0) {
      const ev: SseEvent = { event: eventName || 'message', data: dataLines.join('\n') };
      if (lastId !== undefined) ev.id = lastId;
      out.push(ev);
    }
    dataLines = [];
    eventName = '';
  }

  function processLine(line: string, out: SseEvent[]) {
    if (line === '') {
      dispatch(out);
      return;
    }
    if (line.startsWith(':')) return; // comment / keep-alive
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') dataLines.push(value);
    else if (field === 'event') eventName = value;
    else if (field === 'id') lastId = value;
    // 'retry' and unknown fields are ignored.
  }

  return {
    push(chunk: string): SseEvent[] {
      const out: SseEvent[] = [];
      buffer += chunk;
      // A trailing '\r' may be the first half of '\r\n' split across chunks: keep it for later.
      const holdBack = buffer.endsWith('\r');
      const workable = holdBack ? buffer.slice(0, -1) : buffer;
      const normalised = workable.replace(/\r\n|\r/g, '\n');
      const lines = normalised.split('\n');
      const rest = lines.pop() ?? '';
      for (const line of lines) processLine(line, out);
      buffer = rest + (holdBack ? '\r' : '');
      return out;
    },
    flush(): SseEvent[] {
      const out: SseEvent[] = [];
      if (buffer !== '') {
        processLine(buffer.replace(/\r$/, ''), out);
        buffer = '';
      }
      dispatch(out);
      return out;
    },
  };
}

export type ExplainStreamPart = (
  | { kind: 'token'; text: string }
  | { kind: 'final'; response: ExplainResponse }
  | { kind: 'error'; message: string }
  | { kind: 'ignore' }
) & {
  /** Set only when the event's JSON carried `wellbeing: true` (show support resources). */
  wellbeing?: true;
};

const FINAL_EVENT_NAMES = new Set(['done', 'final', 'result', 'complete']);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Turns one SSE event from /api/ai/explain into a token, the final response, or an error.
 * Accepted shapes (TODO confirm the exact wire format with Aniruddha):
 * - tokens: `data: {"text":"..."}`, `{"token":"..."}`, `{"delta":"..."}`, or raw text `data: ...`
 *   (each token is appended to the text so far);
 * - final: an event named done/final/result, or any JSON with `text` + `source` ('llm' | 'template');
 * - error: an event named `error`.
 */
export function interpretExplainEvent(ev: SseEvent): ExplainStreamPart {
  if (ev.event === 'error') return { kind: 'error', message: ev.data || 'stream error' };
  const raw = ev.data;
  if (raw.trim() === '[DONE]') return { kind: 'ignore' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }

  if (isRecord(parsed)) {
    const part = interpretRecord(parsed, ev.event);
    return hasWellbeingFlag(parsed) ? { ...part, wellbeing: true } : part;
  }

  if (FINAL_EVENT_NAMES.has(ev.event)) return { kind: 'ignore' };
  // A plain-text token (also covers JSON strings like "\"hello\"" decoded to a string).
  if (typeof parsed === 'string') return { kind: 'token', text: parsed };
  return raw === '' ? { kind: 'ignore' } : { kind: 'token', text: raw };
}

function interpretRecord(parsed: Record<string, unknown>, eventName: string): ExplainStreamPart {
  const source = parsed.source;
  const text = parsed.text;
  const looksFinal =
    typeof text === 'string' &&
    (source === 'llm' || source === 'template' || FINAL_EVENT_NAMES.has(eventName));
  if (looksFinal) {
    return {
      kind: 'final',
      response: { text: (text as string).trim(), source: source === 'template' ? 'template' : 'llm' },
    };
  }
  if (typeof parsed.error === 'string') return { kind: 'error', message: parsed.error };
  for (const key of ['text', 'token', 'delta'] as const) {
    const v = parsed[key];
    if (typeof v === 'string') return { kind: 'token', text: v };
  }
  return { kind: 'ignore' };
}
