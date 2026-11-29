import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../../lib/appState';
import { Banner, Button, Card, Icon, type IconName } from '../ui';

/** Kept for older call sites; every section now shares one look. */
export type SectionTone = 'brand' | 'sky' | 'coral' | 'lilac' | 'teal' | 'rose' | 'highlight';

/** A section heading with its icon in a highlighter-yellow dot. The icon is decorative; the words are the heading. */
export function SectionTitle({ icon, children }: { icon: IconName; tone?: SectionTone; children: ReactNode }) {
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight text-ink">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** The "this needs an account" line inside a card: a lock, why, and the way in. */
export function NeedsAccount({ text, action, className = '' }: { text: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-control border border-dashed border-line-strong bg-paper/70 px-4 py-3 ${className}`}>
      <Icon name="lock" size={18} className="shrink-0 text-ink-muted" />
      <p className="min-w-0 flex-1 basis-56 text-sm text-ink-soft">{text}</p>
      {action}
    </div>
  );
}

/**
 * One muted line in a card that needs an account, pointing at the one Sign in button (in Account),
 * so the page doesn't repeat a solid button in every card.
 */
export function SignInLine({ text = 'Needs an account.' }: { text?: ReactNode }) {
  return (
    <p className="text-sm text-ink-muted">
      <Icon name="lock" size={14} className="mr-1 inline-block align-[-2px]" />
      {text}{' '}
      <a href="#account" className="font-semibold text-brand-700 underline">
        Sign in
      </a>
    </p>
  );
}

/**
 * A settings card that needs an account. Signed out and demo explain why; nothing is called there.
 * The inside is mounted per account, so links and tokens held in memory are gone after sign-out.
 */
export function AccountCard({
  title,
  icon,
  tone,
  description,
  demoText,
  before,
  children,
}: {
  title: string;
  icon: IconName;
  tone: SectionTone;
  description: ReactNode;
  demoText: string;
  /** Kept for older call sites: signed out, every card shows the same one line. */
  signedOutText?: string;
  /** Shown in every mode, above the account part. */
  before?: ReactNode;
  children: (uid: string) => ReactNode;
}) {
  const { mode, user } = useApp();
  return (
    <Card
      title={
        <SectionTitle icon={icon} tone={tone}>
          {title}
        </SectionTitle>
      }
      description={description}
    >
      {before}
      {mode === 'signedIn' && user ? (
        <div key={user.id}>{children(user.id)}</div>
      ) : mode === 'demo' ? (
        <p className={`text-sm text-ink-muted ${before ? 'mt-5' : ''}`}>
          <Icon name="lock" size={14} className="mr-1 inline-block align-[-2px]" />
          {demoText}
        </p>
      ) : (
        <div className={before ? 'mt-5' : ''}>
          <SignInLine />
        </div>
      )}
    </Card>
  );
}

/** A calm inline error for a card. */
export function ActionError({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  if (!message) return null;
  return (
    <Banner tone="error" className="mt-3" onDismiss={onDismiss}>
      {message}
    </Banner>
  );
}

const MASK = '••••••••••••••••';

/** A read-only link or token with Copy. `secret` hides the value until Show is pressed. */
export function CopyField({ label, value, hint, secret = false }: { label: string; value: string; hint?: ReactNode; secret?: boolean }) {
  const id = useId();
  const [shown, setShown] = useState(!secret);
  const [note, setNote] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    let text = 'Copied.';
    let failed = false;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      failed = true;
      text = "Couldn't copy on this device. Select the text and copy it yourself.";
    }
    if (gone.current) return;
    if (failed) setShown(true);
    setNote(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(''), 6000);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        readOnly
        value={shown ? value : MASK}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onFocus={(e) => {
          if (shown) e.currentTarget.select();
        }}
        autoComplete="off"
        spellCheck={false}
        className="nums block min-h-11 w-full rounded-control border border-line bg-paper-sunk/60 px-3.5 text-base text-ink"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => void copy()} icon={<Icon name="copy" size={16} />} aria-label={`Copy ${label}`}>
          Copy
        </Button>
        {secret ? (
          <Button variant="ghost" size="sm" onClick={() => setShown((s) => !s)} aria-label={`${shown ? 'Hide' : 'Show'} ${label}`}>
            {shown ? 'Hide' : 'Show'}
          </Button>
        ) : null}
        <span role="status" className="text-sm text-ink-soft">
          {note}
        </span>
      </div>
    </div>
  );
}

/** An inline "before you do this" panel: says what will happen, with a confirm and a cancel button. */
export function ConfirmPanel({
  title,
  text,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  text: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus();
  }, []);
  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      aria-labelledby={id}
      className="mt-3 rounded-control border border-tight-line bg-tight-bg/60 p-4 focus:outline-none"
    >
      <p id={id} className="font-medium text-ink">
        {title}
      </p>
      <p className="mt-1 text-sm text-ink-soft">{text}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button size="sm" onClick={onConfirm} loading={busy} loadingText={busyLabel}>
          {confirmLabel}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
