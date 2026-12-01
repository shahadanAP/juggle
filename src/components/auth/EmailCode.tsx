import { useState, type FormEvent } from 'react';
import { cleanCode, confirmEmail, resendCode } from '../../lib/auth';
import { Button, TextInput } from '../ui';

const LINK = 'min-h-11 font-semibold text-brand-700 underline underline-offset-2 disabled:opacity-50';

/** The last step of a new account: the code emailed to the student. */
export function EmailCode({ email, onBack }: { email: string; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'check' | 'send' | null>(null);

  async function check(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNote('');
    setBusy('check');
    const r = await confirmEmail(email, code);
    setBusy(null);
    // Right code: signed in, and the app moves on when the session arrives.
    if (!r.ok) setError(r.message);
  }

  async function again() {
    setError(null);
    setNote('');
    setBusy('send');
    const r = await resendCode(email);
    setBusy(null);
    if (r.ok) setNote('New code sent.');
    else setError(r.message);
  }

  return (
    <form onSubmit={check} noValidate className="space-y-3">
      <p className="text-sm text-ink-soft">
        We emailed a code to <span className="font-semibold break-all text-ink">{email}</span>. If it isn&apos;t there, check your junk folder.
      </p>
      <TextInput label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(cleanCode(e.target.value))} error={error} />
      <Button type="submit" fullWidth loading={busy === 'check'} loadingText="Checking…">
        Confirm
      </Button>
      <div className="flex flex-wrap justify-between gap-x-4 text-sm">
        <button type="button" className={LINK} disabled={busy !== null} onClick={() => void again()}>
          Send a new code
        </button>
        <button type="button" className={LINK} onClick={onBack}>
          Use a different email
        </button>
      </div>
      <p role="status" className="text-sm text-ink-soft">{note}</p>
    </form>
  );
}
