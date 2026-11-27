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

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const resend = new Resend(requireEnv('RESEND_API_KEY'));
  const result = await resend.emails.send(
    {
      from: requireEnv('EMAIL_FROM'),
      to: email.to,
      subject: email.subject,
      text: email.text,
      headers: {
        'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    },
    { idempotencyKey: hashKey(email.idempotencyKey) },
  );
  if (result.error) throw new HttpError(502, 'Email could not be sent.');
}
