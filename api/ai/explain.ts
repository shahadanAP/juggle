// POST /api/ai/explain: explain a rebalance in 3 sentences or fewer (FR-07).
// With `Accept: text/event-stream` the text streams as server-sent events:
//   data: {"text":"<next piece>"}                      (repeated)
//   event: done / data: {"text":"<full>","source":"llm" | "template"}   (always last)
// Without it, the response is plain JSON `ExplainResponse`. Slow, failed or unusable AI output
// always falls back to the deterministic template, never an error. So do free accounts and spent credits.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { ExplainRequest, ExplainResponse } from '../../src/types/index.js';
import { getCaller } from './_lib/auth.js';
import { charge, type Charge } from './_lib/credits.js';
import { buildExplainPrompt, finalizeExplanation } from './_lib/explain.js';
import { getGemini, logUsage, modelId, thinkingConfig, withRetry, withTimeout } from './_lib/gemini.js';
import { GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { explainRequestSchema } from './_lib/schemas.js';
import { explainTemplate } from './_lib/template.js';

/** The client gives up at 8 s from sending; answer (or send the template) before that. */
export const EXPLAIN_BUDGET_MS = 7_000;
/** Three sentences are about 80 tokens plus thinking; this only stops a runaway answer from billing 65,536. */
export const EXPLAIN_MAX_OUTPUT_TOKENS = 4_096;

function geminiParams(body: ExplainRequest, signal: AbortSignal) {
  return {
    model: modelId(),
    contents: buildExplainPrompt(body),
    config: { systemInstruction: GUARDRAILS, thinkingConfig: thinkingConfig(), maxOutputTokens: EXPLAIN_MAX_OUTPUT_TOKENS, abortSignal: signal },
  };
}

function wantsStream(req: VercelRequest): boolean {
  const accept = req.headers.accept;
  return typeof accept === 'string' && accept.includes('text/event-stream');
}

/** The AI text when it arrives in time and passes the checks; otherwise null (use the template). */
async function explainJson(body: ExplainRequest): Promise<string | null> {
  try {
    const raw = await withTimeout(async (signal) => {
      const response = await withRetry(() => getGemini().models.generateContent(geminiParams(body, signal)), signal);
      logUsage('explain', response);
      return response.text ?? '';
    }, EXPLAIN_BUDGET_MS);
    return finalizeExplanation(raw, body);
  } catch (err) {
    logError('explain', err);
    return null;
  }
}

/** Streams tokens through `send`, then returns the checked full text, or null (use the template). */
async function streamExplanation(body: ExplainRequest, send: (data: { text: string }) => void): Promise<string | null> {
  try {
    const raw = await withTimeout(async (signal) => {
      const stream = await withRetry(
        () => getGemini().models.generateContentStream(geminiParams(body, signal)),
        signal,
      );
      let full = '';
      let last: Parameters<typeof logUsage>[1];
      for await (const chunk of stream) {
        if (signal.aborted) break;
        last = chunk;
        const piece = chunk.text;
        if (piece) {
          full += piece;
          send({ text: piece });
        }
      }
      // The last chunk carries the token counts for the whole answer.
      logUsage('explain', last);
      return full;
    }, EXPLAIN_BUDGET_MS);
    return finalizeExplanation(raw, body);
  } catch (err) {
    logError('explain', err);
    return null;
  }
}

/** The final response; an answer that wasn't the AI's costs nothing. */
async function finish(paid: Charge, body: ExplainRequest, text: string | null): Promise<ExplainResponse> {
  if (text === null) {
    if (paid.ok) await paid.refund();
    return explainTemplate(body);
  }
  return { text, source: 'llm' };
}

async function respondWithStream(res: VercelResponse, paid: Charge, body: ExplainRequest): Promise<void> {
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
  const text = paid.ok ? await streamExplanation(body, send) : null;
  send(await finish(paid, body, text), 'done');
  open = false;
  res.end();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let paid: Charge;
  let body: ExplainRequest;
  try {
    const caller = await getCaller(req, { failOpen: true });
    body = parseBody(explainRequestSchema, req.body, MESSAGES.explainBadRequest);
    paid = await charge(caller, 'explain', undefined, req);
  } catch (err) {
    handleError(res, 'explain', err);
    return;
  }
  if (wantsStream(req)) {
    await respondWithStream(res, paid, body);
    return;
  }
  sendJson(res, 200, await finish(paid, body, paid.ok ? await explainJson(body) : null));
}
