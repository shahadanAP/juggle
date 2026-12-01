import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { PLANS } from '../../logic/credits';
import { Jot } from '../mascot/Jot';
import { JotLauncher } from '../mascot/JotLauncher';
import { buttonClasses, Icon } from '../ui';

/** Jot on a free account: still there to say hello, and what it would take to chat. No AI is called. */
export function LockedJot({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    setTimeout(() => launcher.current?.focus(), 0);
  };
  return createPortal(
    <div data-jot-corner className={className}>
      {open ? (
        <section role="dialog" aria-labelledby="jot-locked" onKeyDown={(e) => e.key === 'Escape' && close()} className="relative w-[min(20rem,calc(100vw-1.5rem))] rounded-panel border border-line bg-paper-raised p-5 text-center shadow-float">
          <button type="button" aria-label="Close" onClick={close} className="absolute top-1.5 right-1.5 grid size-10 place-items-center rounded-full text-ink-muted hover:bg-paper-sunk">
            <Icon name="x" size={16} />
          </button>
          <Jot size={84} mood="wave" className="mx-auto" />
          <h2 id="jot-locked" ref={heading} tabIndex={-1} className="mt-2 font-display text-xl font-extrabold text-ink focus:outline-none">
            I come with a paid plan
          </h2>
          <p className="mt-1 text-sm text-ink-soft">Chat with me and I&apos;ll make room in your week. Plans start at CA${PLANS.starter.price} a month.</p>
          <Link to="/pricing" onClick={() => setOpen(false)} className={`${buttonClasses('primary', 'md', true)} mt-4`}>
            See plans
          </Link>
        </section>
      ) : null}
      {open ? null : <JotLauncher buttonRef={launcher} label="Meet Jot" onOpen={() => setOpen(true)} />}
    </div>,
    document.body,
  );
}
