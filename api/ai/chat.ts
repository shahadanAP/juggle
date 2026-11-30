// POST /api/ai/chat: one turn of the rescue chat. A slow, failed or limited model answers with
// { reply: null }, and the browser answers with its own rules instead. Never an error page.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCaller } from './_lib/auth.js';
import { CHAT_BAD_REQUEST, CHAT_INSTRUCTIONS, CHAT_MAX_OUTPUT_TOKENS, chatLines, chatRequestSchema, modelChatJsonSchema, modelChatSchema, toChat, withinDailyCap, type ChatRequest } from './_lib/chat.js';
import { generateStructured, withTimeout } from './_lib/gemini.js';
import { asData, GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { demoCallAllowed } from './_lib/rateLimit.js';

export const CHAT_BUDGET_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: ChatRequest;
  let allowed: boolean;
  try {
    const caller = await getCaller(req, { failOpen: true });
    body = parseBody(chatRequestSchema, req.body, CHAT_BAD_REQUEST);
    allowed = caller ? await withinDailyCap(caller, 'chat') : demoCallAllowed(req);
  } catch (err) {
    handleError(res, 'chat', err);
    return;
  }
  if (!allowed) {
    sendJson(res, 200, { reply: null, actions: [] });
    return;
  }

  let raw = null;
  try {
    raw = await withTimeout(
      (signal) =>
        generateStructured({
          scope: 'chat',
          system: `${GUARDRAILS}\n\n${CHAT_INSTRUCTIONS}`,
          parts: [{ text: `${asData('data', body.state)}\n\n${asData('document', chatLines(body))}` }],
          schema: modelChatSchema,
          jsonSchema: modelChatJsonSchema,
          maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
          signal,
        }),
      CHAT_BUDGET_MS,
    );
  } catch (err) {
    logError('chat', err);
  }
  sendJson(res, 200, toChat(raw));
}
