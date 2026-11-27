// POST /api/integrations/upgrade-intent: the student tapped "Upgrade" (FR-23, the pilot's conversion KPI).
// Records an `upgrade_started` event and `upgradeIntentAt`. While PILOT_UNLOCK is on (the default),
// Pro is free and the front end stops here; otherwise it goes on to Stripe Checkout (test mode).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../_lib/auth.js';
import { logEvent, patchUserState } from '../_lib/db.js';
import { allowMethods, handleError, sendJson } from '../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const upgradeIntentAt = new Date().toISOString();
    const pilotUnlock = process.env.PILOT_UNLOCK !== 'false';
    await logEvent(userId, 'upgrade_started', { pilotUnlock });
    await patchUserState(userId, (state) => ({ ...state, upgradeIntentAt }));
    sendJson(res, 200, { upgradeIntentAt, pilotUnlock, checkout: !pilotUnlock });
  } catch (err) {
    handleError(res, err);
  }
}
