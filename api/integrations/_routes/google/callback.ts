// GET /api/integrations/google/callback?code&state (FR-14). Google sends the browser here after
// the consent screen. Stores the refresh token in google_tokens, creates (or reuses) the "Juggle"
// calendar, then redirects to /settings?google=connected (or =denied / =error).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getGoogleToken, getPlanBlocks, upsertGoogleToken } from '../../_lib/db.js';
import {
  calendarExists,
  clearStateCookie,
  createJuggleCalendar,
  exchangeCode,
  readCookie,
  revokeAtGoogle,
  SCOPES,
  settingsUrl,
  STATE_COOKIE,
  verifyState,
} from '../../_lib/google.js';
import { allowMethods } from '../../_lib/http.js';

const DEFAULT_TZ = 'America/Edmonton';

function back(res: VercelResponse, result: 'connected' | 'denied' | 'error'): void {
  let location: string;
  try {
    location = settingsUrl(result);
  } catch {
    location = `/settings?google=${result}`;
  }
  res.setHeader('Location', location);
  res.status(302).end();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer'); // the code is in this URL
  res.setHeader('Set-Cookie', clearStateCookie());
  try {
    const { code, state, error } = req.query;
    const userId = verifyState(state, readCookie(req, STATE_COOKIE));
    if (!userId) return back(res, 'error');
    if (typeof error === 'string' || typeof code !== 'string' || !code) return back(res, 'denied');

    const tokens = await exchangeCode(code);
    const granted = tokens.scope.split(' ');
    if (!SCOPES.every((s) => granted.includes(s))) {
      // The student unticked calendar access on the consent screen.
      await revokeAtGoogle(tokens.refreshToken ?? tokens.accessToken);
      return back(res, 'denied');
    }

    const existing = await getGoogleToken(userId);
    const refreshToken = tokens.refreshToken ?? existing?.refresh_token;
    if (!refreshToken) return back(res, 'error');

    let calendarId = existing?.calendar_id ?? null;
    if (!calendarId || !(await calendarExists(tokens.accessToken, calendarId))) {
      const saved = await getPlanBlocks(userId); // only the time zone is used here
      calendarId = await createJuggleCalendar(tokens.accessToken, saved?.timezone || DEFAULT_TZ);
    }
    await upsertGoogleToken({ user_id: userId, refresh_token: refreshToken, calendar_id: calendarId });
    back(res, 'connected');
  } catch (err) {
    const name = err instanceof Error ? err.name : typeof err;
    console.error(`[integrations] google callback failed: ${name}`);
    back(res, 'error');
  }
}
