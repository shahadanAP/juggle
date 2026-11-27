// GET|POST /api/integrations/unsubscribe?token=…: turns the user's email notifications off (FR-08).
// GET is the link in the email; POST is one-click unsubscribe from the mail app (RFC 8058).
// Safe to repeat. A bad token is a 404; a valid token always gets the same calm confirmation.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { UserState } from '../../../src/types/index.js';
import { getUserStateRow, updateUserStateIfUnchanged } from '../_lib/db.js';
import { allowMethods, handleError, sendError } from '../_lib/http.js';
import { verifyUnsubscribeToken } from '../_lib/unsubscribe.js';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function page(appUrl: string | undefined): string {
  const link = appUrl ? `<p><a href="${escapeHtml(appUrl.replace(/\/+$/, ''))}">Open Juggle</a></p>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Unsubscribed · Juggle</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5;">
<h1 style="font-size: 1.25rem;">You're unsubscribed</h1>
<p>Juggle won't send you emails any more. You can turn them back on any time in Settings.</p>
${link}
</body></html>`;
}

/** Sets notifications.email = false, retrying once if the student saved at the same moment. */
async function turnEmailOff(userId: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await getUserStateRow(userId);
    const state = row?.state as UserState | undefined;
    const prefs = state?.input?.profile?.notifications;
    if (!row || !state || !prefs || prefs.email === false) return;
    const next: UserState = {
      ...state,
      input: { ...state.input, profile: { ...state.input.profile, notifications: { ...prefs, email: false } } },
    };
    if (await updateUserStateIfUnchanged(userId, next, row.updated_at)) return;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET', 'POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  try {
    const raw = req.query.token;
    const userId = verifyUnsubscribeToken(typeof raw === 'string' ? raw : null);
    if (!userId) return sendError(res, 404, 'This unsubscribe link is not valid.');

    await turnEmailOff(userId);

    if (req.method === 'POST') {
      res.status(200).send('');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(page(process.env.APP_URL));
  } catch (err) {
    handleError(res, err);
  }
}
