// Sending email with Resend. Plain text only; the playbook writes the wording.
import { createHash } from 'node:crypto';
import { Resend } from 'resend';
import type { PlannedNotification } from '../../../src/types/index.js';
import { HttpError, requireEnv } from './http.js';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  unsubscribeUrl: string;
  /** Any string; hashed so it fits Resend's limit. Same key within 24 h → Resend sends once. */
  idempotencyKey: string;
}

/** The email body: the planned text, then a link to the app and the unsubscribe link. */
export function emailText(n: PlannedNotification, appUrl: string, unsubscribeUrl: string): string {
  return [
    n.body,
    '',
    `Open Juggle: ${appUrl.replace(/\/+$/, '')}`,
    '',
    '—',
    'You get at most one email a day from Juggle.',
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n');
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

function payload(from: string, email: OutgoingEmail) {
  return {
    from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    headers: {
      'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const resend = new Resend(requireEnv('RESEND_API_KEY'));
  const result = await resend.emails.send(payload(requireEnv('EMAIL_FROM'), email), { idempotencyKey: hashKey(email.idempotencyKey) });
  if (result.error) throw new HttpError(502, 'Email could not be sent.');
}

/** Most emails Resend accepts in one batch call. */
export const BATCH_MAX = 100;

/**
 * Sends many emails in as few calls as possible (Resend's batch API, up to 100 per call), so a big
 * night stays far under Resend's request rate limit and the job's time budget. Same emails, same
 * headers. Returns, per email, whether Resend accepted it. Never throws: a failed call fails only
 * its own batch, and one bad address fails only its own email.
 */
export async function sendEmails(emails: OutgoingEmail[]): Promise<boolean[]> {
  const ok: boolean[] = [];
  for (let i = 0; i < emails.length; i += BATCH_MAX) {
    const chunk = emails.slice(i, i + BATCH_MAX);
    try {
      const resend = new Resend(requireEnv('RESEND_API_KEY'));
      const from = requireEnv('EMAIL_FROM');
      // The same batch sent again (a retried tick) is delivered once.
      const idempotencyKey = hashKey(`batch:${chunk.map((e) => e.idempotencyKey).sort().join('\n')}`);
      const result = await resend.batch.send(
        chunk.map((e) => payload(from, e)),
        { idempotencyKey, batchValidation: 'permissive' },
      );
      const rejected = new Set((result.data?.errors ?? []).map((e) => e.index));
      ok.push(...chunk.map((_, j) => !result.error && !!result.data && !rejected.has(j)));
    } catch {
      ok.push(...chunk.map(() => false));
    }
  }
  return ok;
}
