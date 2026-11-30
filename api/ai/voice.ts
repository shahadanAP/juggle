// POST /api/ai/voice: a one-use pass for talking to Gemini by voice from the browser. The real
// key never leaves the server. The pass fixes the model, the instructions and the allowed actions,
// starts within a minute and ends after half an hour.
import { EndSensitivity, Modality, StartSensitivity } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCaller } from './_lib/auth.js';
import { getGemini } from './_lib/gemini.js';
import { allowPost, handleError, logError, sendError, sendJson } from './_lib/http.js';
import { LIVE_INSTRUCTIONS, LIVE_SESSION_MS, LIVE_START_MS, LIVE_TOOLS, liveModel, liveVoice } from './_lib/live.js';
import { demoCallAllowed } from './_lib/rateLimit.js';

export const LIVE_UNAVAILABLE = 'Voice isn’t available right now. You can still type.';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const caller = await getCaller(req, { failOpen: true });
    if (!caller && !demoCallAllowed(req)) {
      sendError(res, 429, LIVE_UNAVAILABLE);
      return;
    }
  } catch (err) {
    handleError(res, 'live', err);
    return;
  }
  const model = liveModel();
  try {
    const now = Date.now();
    const token = await getGemini().authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + LIVE_SESSION_MS).toISOString(),
        newSessionExpireTime: new Date(now + LIVE_START_MS).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            // English, so a short spoken "yes" isn't heard as another language.
            speechConfig: { languageCode: 'en-US', voiceConfig: { prebuiltVoiceConfig: { voiceName: liveVoice() } } },
            systemInstruction: LIVE_INSTRUCTIONS,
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
          },
        },
        // The browser may not change any of the settings above.
        lockAdditionalFields: [],
        httpOptions: { apiVersion: 'v1alpha' },
      },
    });
    if (!token.name) throw new Error('no token');
    sendJson(res, 200, { token: token.name, model });
  } catch (err) {
    logError('live', err);
    sendError(res, 503, LIVE_UNAVAILABLE);
  }
}
