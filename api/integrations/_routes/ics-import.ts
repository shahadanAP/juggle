// POST /api/integrations/ics-import { url } → [{ uid, title, start, end }] (FR-20, D2L import).
// Fetches the student's calendar feed server-side (https only, 5 s, ≤ 1 MB, never a private
// address) and returns Prajnya's parseICS() result. Nothing is saved: Shahadan's confirm table
// shows the events and the student picks what to keep.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { parseICS } from '../../../src/playbooks/index.js';
import { requireUser } from '../_lib/auth.js';
import { allowMethods, handleError, HttpError, parseBody, sendJson } from '../_lib/http.js';
import { checkFeedUrl, downloadFeed } from '../_lib/icsFetch.js';

const Body = z.object({ url: z.string().min(1).max(2048) });
const BAD_BODY = 'Paste the https link of your calendar feed (from D2L: Calendar → Subscribe).';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    await requireUser(req);
    const { url } = parseBody(req.body, Body, BAD_BODY);
    checkFeedUrl(url); // 400 before any network call

    const text = await downloadFeed(url);
    if (!/BEGIN:VCALENDAR/i.test(text.slice(0, 4096))) {
      throw new HttpError(422, 'That link isn’t a calendar feed. In D2L, open Calendar → Subscribe and copy that link.');
    }

    let events: ReturnType<typeof parseICS>;
    try {
      events = parseICS(text);
    } catch (err) {
      if (String(err).includes('not implemented')) throw new HttpError(501, 'Calendar import is not ready yet.');
      throw new HttpError(422, 'Juggle couldn’t read that calendar.');
    }
    sendJson(res, 200, events);
  } catch (err) {
    handleError(res, err);
  }
}
