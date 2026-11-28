import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PostingRouteState } from '../imports/PostingImport';
import { controlClass } from '../onboarding/styles';
import { Button, Card, Icon } from '../ui';

const MIN_CHARS = 40;

/**
 * Paste a whole job posting right on the Applications page. The posting screen reads it (company,
 * role, deadline, a short summary and what to send) and asks when the student wants to apply.
 */
export function PastePosting({ disabled }: { disabled?: boolean }) {
  const id = useId();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  function read() {
    if (text.trim().length < MIN_CHARS) {
      setError('Paste the whole posting, including the company, role and deadline if it has one.');
      document.getElementById(`${id}-text`)?.focus();
      return;
    }
    const state: PostingRouteState = { postingText: text.trim() };
    navigate('/import/posting', { state });
  }

  return (
    <Card>
      <label htmlFor={`${id}-text`} className="flex items-center gap-2 font-semibold text-ink">
        <Icon name="briefcase" size={18} className="text-brand-700" />
        Found a posting? Paste it here
      </label>
      <p id={`${id}-hint`} className="mt-1 text-sm text-ink-soft">
        Juggle pulls out the deadline, a short summary and what to send, then asks when you want to apply and plans the time.
      </p>
      <textarea
        id={`${id}-text`}
        rows={4}
        value={text}
        disabled={disabled}
        placeholder="Paste the full job description…"
        aria-describedby={[`${id}-hint`, error ? `${id}-error` : ''].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        className={`${controlClass(!!error)} mt-2 py-2.5`}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-over">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button disabled={disabled} onClick={read} icon={<Icon name="sparkle" size={18} />}>
          Read posting
        </Button>
        <span className="text-sm text-ink-muted">Nothing is added until you check it.</span>
      </div>
    </Card>
  );
}
