// GET /api/integrations/nightly: the daily cron job (FR-08). GET only; Vercel cron only (CRON_SECRET).
// For each user with email on: week loads → planNotifications → send via Resend → log the key.
// Idempotent: logged keys are never planned again, and Resend's idempotency key covers the gap
// between a send and its log write. Only counts are logged, never emails, tokens or plan data.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { DateTime } from 'luxon';
import { computeWeeklyLoad } from '../../../src/logic/index.js';
import { planNotifications } from '../../../src/playbooks/index.js';
import type { UserState, WeekLoad } from '../../../src/types/index.js';
import { requireCron } from '../_lib/auth.js';
import {
  getSentKeys,
  getUserEmail,
  listUserStates,
  logNotification,
  updateUserStateIfUnchanged,
  type UserStateRow,
} from '../_lib/db.js';
import { emailText, sendEmail } from '../_lib/email.js';
import { allowMethods, handleError, requireEnv, sendJson } from '../_lib/http.js';
import { unsubscribeUrl } from '../_lib/unsubscribe.js';

const DEFAULT_TZ = 'America/Edmonton';

/** `UserState` plus the week loads the nightly job saved last time (not in the shared type yet). */
export type NightlyState = UserState & { prevWeeks?: WeekLoad[] };

export interface NightlySummary {
  users: number;   // rows looked at
  emailed: number; // emails sent this run
  skipped: number; // email off, or no address
  failed: number;  // users whose run hit an error (retried tomorrow)
}

type Outcome = 'emailed' | 'nothing' | 'skipped';

async function runForUser(row: UserStateRow, appUrl: string): Promise<{ outcome: Outcome; sent: number }> {
  const state = row.state as NightlyState;
  const input = state?.input;
  if (!input?.profile?.notifications?.email) return { outcome: 'skipped', sent: 0 };

  const tz = input.profile.timezone || DEFAULT_TZ;
  const today = DateTime.now().setZone(tz).toISODate() ?? DateTime.now().setZone(DEFAULT_TZ).toISODate()!;
  const weeks = computeWeeklyLoad(input);
  const due = planNotifications({
    input,
    prevWeeks: state.prevWeeks ?? [],
    weeks,
    today,
    sentKeys: await getSentKeys(row.user_id),
    lastCheckins: (input.checkins ?? []).map((c) => c.date),
  });

  let sent = 0;
  if (due.length) {
    const to = await getUserEmail(row.user_id);
    if (!to) return { outcome: 'skipped', sent: 0 };
    const unsub = unsubscribeUrl(row.user_id);
    for (const n of due) {
      await sendEmail({
        to,
        subject: n.subject,
        text: emailText(n, appUrl, unsub),
        unsubscribeUrl: unsub,
        idempotencyKey: `${row.user_id}:${n.key}`,
      });
      // Log only after a successful send, so a failed send is retried tomorrow.
      await logNotification(row.user_id, n.key);
      sent++;
    }
  }

  // Remember today's loads so tomorrow can tell which weeks are newly red. If the student saved
  // in the meantime we skip this; their save wins and tomorrow's run stores it instead.
  await updateUserStateIfUnchanged(row.user_id, { ...state, prevWeeks: weeks }, row.updated_at);
  return { outcome: sent ? 'emailed' : 'nothing', sent };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return; // Vercel cron sends GET
  res.setHeader('Cache-Control', 'no-store');
  try {
    requireCron(req);
    const appUrl = requireEnv('APP_URL');
    const rows = await listUserStates();
    const summary: NightlySummary = { users: rows.length, emailed: 0, skipped: 0, failed: 0 };

    for (const row of rows) {
      try {
        const { outcome, sent } = await runForUser(row, appUrl);
        summary.emailed += sent;
        if (outcome === 'skipped') summary.skipped++;
      } catch {
        summary.failed++; // details deliberately not logged (could contain student data)
      }
    }

    console.log(
      `[integrations] nightly: users=${summary.users} emailed=${summary.emailed} skipped=${summary.skipped} failed=${summary.failed}`,
    );
    sendJson(res, 200, summary);
  } catch (err) {
    handleError(res, err);
  }
}
