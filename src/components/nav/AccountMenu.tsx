import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { DESTINATIONS, isActivePath } from '../../lib/nav';
import { Icon } from '../ui';

/** Settings, Pricing and Privacy: visited now and then, so they live behind the account. */
const ACCOUNT_LINKS = DESTINATIONS.filter((d) => d.group === 'account');

function useAccount() {
  const { mode, user, exitDemo, signOut } = useApp();
  if (mode === 'demo') {
    return { name: 'Priya', detail: 'Demo, nothing is saved', initial: 'P', leave: 'Exit demo', onLeave: exitDemo };
  }
  if (mode === 'signedIn') {
    const email = user?.email ?? '';
    const name = email.split('@')[0] || 'Your account';
    return { name, detail: email || 'Signed in', initial: (name[0] ?? 'Y').toUpperCase(), leave: 'Sign out', onLeave: () => void signOut() };
  }
  // Not signed in: the settings are still one click away, with nothing to sign out of.
  return { name: 'You', detail: 'Not signed in', initial: 'Y', leave: null, onLeave: null };
}

function Avatar({ initial, size = 32 }: { initial: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-full bg-brand-700 font-display text-sm font-extrabold text-white"
    >
      {initial}
    </span>
  );
}

const ROW = 'flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-[14.5px] text-ink transition-colors duration-150 hover:bg-paper-sunk';

function AccountLinks({ onPick, onLeave, leave }: { onPick: () => void; onLeave: (() => void) | null; leave: string | null }) {
  const { pathname } = useLocation();
  return (
    <>
      <ul>
        {ACCOUNT_LINKS.map((d) => (
          <li key={d.to}>
            <Link to={d.to} onClick={onPick} aria-current={isActivePath(d.to, pathname) ? 'page' : undefined} className={`${ROW} aria-[current=page]:font-semibold`}>
              <Icon name={d.icon} size={18} className="shrink-0 text-ink-muted" />
              {d.label}
            </Link>
          </li>
        ))}
      </ul>
      {onLeave && leave ? (
        <>
          <div className="my-1 border-t border-line" />
          <button
            type="button"
            onClick={() => {
              onPick();
              onLeave();
            }}
            className={ROW}
          >
            <Icon name="logout" size={18} className="shrink-0 text-ink-muted" />
            {leave}
          </button>
        </>
      ) : null}
    </>
  );
}

/**
 * The sidebar's foot: who is using Juggle. Clicking it opens Settings, Pricing, Privacy and
 * Sign out (or Exit demo) above it. Closes on a pick, a click outside, Escape or a new page.
 */
export function AccountButton() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { pathname } = useLocation();
  const [at, setAt] = useState(pathname);
  if (at !== pathname) {
    setAt(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      {open ? (
        <div
          id={panelId}
          className="absolute bottom-full left-0 z-40 mb-2 w-60 rounded-card border border-line bg-paper-raised p-1.5 shadow-float max-xl:bottom-0 max-xl:left-full max-xl:mb-0 max-xl:ml-2"
        >
          <p className="px-3 pt-1.5 pb-2 text-sm text-ink-muted">
            <span className="block truncate font-semibold text-ink">{account.name}</span>
            <span className="block truncate">{account.detail}</span>
          </p>
          <AccountLinks onPick={() => setOpen(false)} onLeave={account.onLeave} leave={account.leave} />
        </div>
      ) : null}
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        title="Account"
        className="flex min-h-12 w-full items-center gap-2.5 rounded-control px-2 text-left transition-colors duration-150 hover:bg-paper-sunk/70 max-xl:justify-center"
      >
        <Avatar initial={account.initial} />
        <span className="min-w-0 flex-1 max-xl:sr-only">
          <span className="block truncate text-sm font-semibold text-ink">{account.name}</span>
          <span className="block truncate text-xs text-ink-muted">{account.detail}</span>
        </span>
        <span className="sr-only">, account menu</span>
        <Icon name="chevron-down" size={16} className={`shrink-0 text-ink-muted transition-transform duration-200 max-xl:hidden ${open ? '' : 'rotate-180'}`} />
      </button>
    </div>
  );
}

/** The phone menu's first row: the account, opening in place to the same links. */
export function AccountSection({ onPick }: { onPick: () => void }) {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section aria-label="Account" className="overflow-hidden rounded-card border border-line bg-paper-raised">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-paper"
      >
        <Avatar initial={account.initial} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{account.name}</span>
          <span className="block truncate text-sm text-ink-muted">{account.detail}</span>
        </span>
        <span className="text-sm font-semibold text-brand-800">Account</span>
        <Icon name="chevron-down" size={18} className={`shrink-0 text-ink-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div id={panelId} className="border-t border-line p-1.5">
          <AccountLinks onPick={onPick} onLeave={account.onLeave} leave={account.leave} />
        </div>
      ) : null}
    </section>
  );
}
