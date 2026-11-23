import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal panel: a bottom sheet on phones, a centred dialog from `sm` up.
 * Focus moves into it on open (the heading), Tab stays inside, Escape closes, and focus returns to
 * whatever was focused before it opened (usually the button that opened it).
 */
export function Sheet({
  title,
  description,
  onClose,
  children,
  footer,
  returnFocusTo,
}: {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Where focus goes on close when the element that opened the sheet is gone. */
  returnFocusTo?: () => HTMLElement | null;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef(onClose);
  const fallbackRef = useRef(returnFocusTo);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    closeRef.current = onClose;
    fallbackRef.current = returnFocusTo;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    heading.current?.focus({ preventScroll: true });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === heading.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      // Wait a tick: the opener may be re-rendered (or replaced) by the same update that closed us.
      // Something else (e.g. the Rebalance card) may have taken focus already: leave it there.
      setTimeout(() => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        if (opener && opener !== document.body && document.contains(opener)) opener.focus();
        else fallbackRef.current?.()?.focus();
      }, 0);
    };
  }, []);

  // Portal to <body>: an animated (transformed) ancestor would otherwise trap `position: fixed`.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-ink/40" aria-hidden="true" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-line bg-paper-raised shadow-[0_-12px_40px_-20px_rgb(29_36_34/0.45)] animate-rise sm:max-w-xl sm:rounded-3xl"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-5 pt-3 pb-2 sm:pt-5">
          <div className="min-w-0">
            <h2 ref={heading} id={titleId} tabIndex={-1} className="font-display text-xl font-semibold text-ink focus:outline-none">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-0.5 text-sm text-ink-soft">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft hover:bg-paper-sunk"
            aria-label="Close"
          >
            <Icon name="x" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer ? (
          <div className="border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
