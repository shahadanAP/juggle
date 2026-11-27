// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emailText, hashKey, sendEmail } from '../_lib/email.js';
import { HttpError } from '../_lib/http.js';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send } };
  }),
}));

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', 'Juggle <hello@juggle.example>');
  send.mockReset().mockResolvedValue({ data: { id: 'em_1' }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

const mail = {
  to: 'priya@example.com',
  subject: 'Heads-up',
  text: 'Body',
  unsubscribeUrl: 'https://juggle.example/api/integrations/unsubscribe?token=x',
  idempotencyKey: 'user:crunch:2026-12-14',
};

describe('emailText', () => {
  it('adds the app link and the unsubscribe link after the body', () => {
    const text = emailText(
      { kind: 'crunch', key: 'k', subject: 's', body: 'Week 15 looks busy.' },
      'https://juggle.example/',
      mail.unsubscribeUrl,
    );
    expect(text.startsWith('Week 15 looks busy.')).toBe(true);
    expect(text).toContain('Open Juggle: https://juggle.example\n');
    expect(text.endsWith(`Unsubscribe: ${mail.unsubscribeUrl}`)).toBe(true);
  });
});

describe('sendEmail', () => {
  it('sends plain text from EMAIL_FROM with one-click unsubscribe headers and a hashed idempotency key', async () => {
    await sendEmail(mail);
    expect(send).toHaveBeenCalledWith(
      {
        from: 'Juggle <hello@juggle.example>',
        to: 'priya@example.com',
        subject: 'Heads-up',
        text: 'Body',
        headers: {
          'List-Unsubscribe': `<${mail.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      },
      { idempotencyKey: hashKey(mail.idempotencyKey) },
    );
    expect(hashKey('a')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('throws a plain error (no address) when Resend refuses', async () => {
    send.mockResolvedValueOnce({ data: null, error: { name: 'validation_error', message: 'bad priya@example.com' } });
    const err = await sendEmail(mail).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(String(err.message)).not.toContain('@');
  });

  it('refuses to run without configuration', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    await expect(sendEmail(mail)).rejects.toBeInstanceOf(HttpError);
    expect(send).not.toHaveBeenCalled();
  });
});
