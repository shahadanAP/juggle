// POST /api/ai/explain: explain a rebalance in 3 sentences or fewer (FR-07).
// With `Accept: text/event-stream` the text streams as server-sent events:
//   data: {"text":"<next piece>"}                      (repeated)
//   event: done / data: {"text":"<full>","source":"llm" | "template"}   (always last)
// Without it, the response is plain JSON `ExplainResponse`. Slow, failed or unusable AI output
// always falls back to the deterministic template, never an error.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { ExplainRequest, ExplainResponse } from '../../src/types/index.js';
import { buildExplainPrompt, finalizeExplanation } from './_lib/explain.js';
import { getGemini, modelId, withRetry, withTimeout } from './_lib/gemini.js';
import { GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { explainRequestSchema } from './_lib/schemas.js';
import { explainTemplate } from './_lib/template.js';

/** The client gives up at 8 s from sending; answer (or send the template) before that. */
export const EXPLAIN_BUDGET_MS = 7_000;

function geminiParams(body: ExplainRequest, signal: AbortSignal) {
  return {
    model: modelId(),
    contents: buildExplainPrompt(body),
    config: { systemInstruction: GUARDRAILS, abortSignal: signal },
  };
}

function wantsStream(req: VercelRequest): boolean {
  const accept = req.headers.accept;
  return typeof accept === 'string' && accept.includes('text/event-stream');
}

async function explainJson(body: ExplainRequest): Promise<ExplainResponse> {
  try {
    const raw = await withTimeout(async (signal) => {
      const response = await withRetry(() => getGemini().models.generateContent(geminiParams(body, signal)), signal);
      return response.text ?? '';
    }, EXPLAIN_BUDGET_MS);
    const text = finalizeExplanation(raw, body);
    if (text) return { text, source: 'llm' };
  } catch (err) {
    logError('explain', err);
  }
  return explainTemplate(body);
}

async function explainStream(body: ExplainRequest, res: VercelResponse): Promise<void> {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // After the final event nothing else may be written (a timed-out stream can still be draining).
  let open = true;
  const send = (data: ExplainResponse | { text: string }, event?: string) => {
    if (!open) return;
    res.write(`${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
  };

  let final: ExplainResponse | null = null;
  try {
    const raw = await withTimeout(async (signal) => {
      const stream = await withRetry(
        () => getGemini().models.generateContentStream(geminiParams(body, signal)),
        signal,
      );
      let full = '';
      for await (const chunk of stream) {
        if (signal.aborted) break;
        const piece = chunk.text;
        if (piece) {
          full += piece;
          send({ text: piece });
        }
      }
      return full;
    }, EXPLAIN_BUDGET_MS);
    const text = finalizeExplanation(raw, body);
    if (text) final = { text, source: 'llm' };
  } catch (err) {
    logError('explain', err);
  }
  send(final ?? explainTemplate(body), 'done');
  open = false;
  res.end();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: ExplainRequest;
  try {
    body = parseBody(explainRequestSchema, req.body, MESSAGES.explainBadRequest);
  } catch (err) {
    handleError(res, 'explain', err);
    return;
  }
  if (wantsStream(req)) await explainStream(body, res);
  else sendJson(res, 200, await explainJson(body));
}
