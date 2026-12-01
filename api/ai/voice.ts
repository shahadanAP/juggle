// POST /api/ai/voice: a one-use pass for talking to Gemini by voice from the browser. The real
// key never leaves the server. The pass fixes the model, the instructions (with the student's plan
// data as it is when the call starts) and the allowed actions, starts within a minute and ends after
// VOICE_MINUTES. Paid plans only: the call's credits are taken when it starts, because Gemini's bill can't
// be read afterwards and only the pass can end a call.
import { EndSensitivity, Modality, StartSensitivity } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { getCaller } from './_lib/auth.js';
import { charge, type Charge } from './_lib/credits.js';
import { MAX_CHAT_STATE, withinDailyCap } from './_lib/chat.js';
import { getGemini } from './_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { LIVE_GRACE_MS, LIVE_SESSION_MS, LIVE_START_MS, LIVE_TOOLS, liveInstructions, liveModel, liveVoice, liveWindow } from './_lib/live.js';

export const LIVE_UNAVAILABLE = 'Voice isn’t available right now. You can still type.';

/** The plan data as the chat sends it. An older browser sends nothing, and then sends it itself. */
const voiceRequestSchema = z.object({ plan: z.string().max(MAX_CHAT_STATE).optional() }).strict();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let plan = '';
  let paid: Charge;
  try {
    const caller = await getCaller(req);
    const empty = req.body === undefined || req.body === null || req.body === '';
    plan = (empty ? {} : parseBody(voiceRequestSchema, req.body, LIVE_UNAVAILABLE)).plan?.trim() ?? '';
    if (caller && !(await withinDailyCap(caller, 'voice'))) {
      sendError(res, 429, LIVE_UNAVAILABLE);
      return;
    }
    paid = await charge(caller, 'voice', undefined, req);
    if (!paid.ok) {
      sendError(res, paid.status, paid.message);
      return;
    }
  } catch (err) {
    handleError(res, 'live', err);
    return;
  }
  const model = liveModel();
  const instructions = liveInstructions(plan);
  try {
    const now = Date.now();
    const token = await getGemini().authTokens.create({
      config: {
        uses: 1,
        // The browser says goodbye at LIVE_SESSION_MS; this is for one that doesn't.
        expireTime: new Date(now + LIVE_SESSION_MS + LIVE_GRACE_MS).toISOString(),
        newSessionExpireTime: new Date(now + LIVE_START_MS).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            // English, so a short spoken "yes" isn't heard as another language.
            speechConfig: { languageCode: 'en-US', voiceConfig: { prebuiltVoiceConfig: { voiceName: liveVoice() } } },
            systemInstruction: instructions,
            tools: [{ functionDeclarations: LIVE_TOOLS }],
            // Only clear, sustained speech counts as the student talking: a cough, a chair or a
            // word in the background doesn't cut Juggle off or end the student's turn early.
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                prefixPaddingMs: 320,
                // Short enough to answer promptly, long enough not to cut off a pause.
                silenceDurationMs: 700,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            // The oldest talk is dropped once the call's memory is long (see liveWindow).
            contextWindowCompression: liveWindow(instructions),
          },
        },
        // The browser may not change any of the settings above.
        lockAdditionalFields: [],
        httpOptions: { apiVersion: 'v1alpha' },
      },
    });
    if (!token.name) throw new Error('no token');
    sendJson(res, 200, { token: token.name, model, planInInstructions: !!plan, endsInMs: LIVE_SESSION_MS });
  } catch (err) {
    logError('live', err);
    await paid.refund();
    sendError(res, 503, LIVE_UNAVAILABLE);
  }
}
