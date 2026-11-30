// POST /api/integrations/google/sync → { upserted, deleted, unchanged } (FR-14).
// Writes every PlanBlock of the saved schedule into the "Juggle" calendar (event id derived from the
// block id) and deletes events whose block is gone. Runs on demand, so changes show in seconds.
// Not connected, or access revoked in Google → 403 (the front end then offers "Connect again").
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { deleteGoogleToken, getGoogleToken, getPlanBlocks } from '../../_lib/db.js';
import { accessTokenFor, deleteEvent, eventFor, type EventBody, forEachLimit, GoogleAccessLost, listEvents, unchanged, upsertEvent } from '../../_lib/google.js';
import { allowMethods, handleError, HttpError, sendJson } from '../../_lib/http.js';

const DEFAULT_TZ = 'America/Edmonton';
const CONCURRENCY = 6;
const LOST = 'Google Calendar access was removed. Connect again to keep syncing.';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  let userId: string | null = null;
  try {
    userId = await requireUser(req);
    const row = await getGoogleToken(userId);
    if (!row?.calendar_id) throw new HttpError(403, 'Google Calendar is not connected. Connect it first.');
    const calendarId = row.calendar_id;

    const accessToken = await accessTokenFor(row.refresh_token);
    // Only the blocks and time zone, not the whole saved plan.
    const plan = await getPlanBlocks(userId);
    const timeZone = plan?.timezone || DEFAULT_TZ;
    const wanted = new Map<string, EventBody>();
    for (const b of plan?.blocks ?? []) {
      if (!(Date.parse(b.end) > Date.parse(b.start))) continue; // skip malformed blocks
      const event = eventFor(b, timeZone);
      wanted.set(event.id, event);
    }

    const existing = new Map((await listEvents(accessToken, calendarId)).map((e) => [e.id, e]));
    const toWrite = [...wanted.values()].filter((e) => {
      const had = existing.get(e.id);
      return !had || !unchanged(had, e);
    });
    const toDelete = [...existing.keys()].filter((id) => !wanted.has(id));

    await forEachLimit(toWrite, CONCURRENCY, (e) => upsertEvent(accessToken, calendarId, e, existing.has(e.id)));
    await forEachLimit(toDelete, CONCURRENCY, (id) => deleteEvent(accessToken, calendarId, id));

    sendJson(res, 200, { upserted: toWrite.length, deleted: toDelete.length, unchanged: wanted.size - toWrite.length });
  } catch (err) {
    if (err instanceof GoogleAccessLost && userId) {
      try {
        await deleteGoogleToken(userId);
      } catch {
        // still tell the student to reconnect
      }
      return handleError(res, new HttpError(403, LOST));
    }
    handleError(res, err);
  }
}
