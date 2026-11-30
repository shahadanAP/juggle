import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { DESTINATIONS, GROUP_LABEL, QUICK_ACTIONS, matches } from '../../lib/nav';
import { useReducedMotionSafe } from '../motion';
import { Icon, type IconName } from '../ui';

const OPEN_EVENT = 'juggle:open-search';

/** Opens search from anywhere (the sidebar button, the phone menu). */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** "Ctrl K" on Windows and Linux, "⌘K" on a Mac. */
export function shortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl K';
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K';
}

interface Item {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  section: string;
  run: () => void;
  fields: string[];
}

/**
 * Search for every screen and the common actions. Opens with Ctrl K / ⌘K or "/", and from the
 * search buttons. Type to filter, arrows to move, Enter to go, Escape to close. Focus stays in the
 * search field (the list uses aria-activedescendant) and goes back where it was on close.
 */
/** Best match first (the name itself, then words in it), keeping each section together. */
function ranked(query: string, found: Item[]): Item[] {
  const q = query.trim().toLowerCase();
  if (!q) return found;
  const rank = (it: Item) => {
    const label = it.label.toLowerCase();
    if (label === q) return 0;
    if (label.startsWith(q)) return 1;
    if (label.split(/\s+/).some((w) => w.startsWith(q))) return 2;
    return it.fields.slice(2).some((f) => f.toLowerCase().startsWith(q)) ? 3 : 4;
  };
  const best = new Map<string, number>();
  // Between equal matches a screen beats a quick action, which is usually one step inside a screen.
  for (const it of found) best.set(it.section, Math.min(best.get(it.section) ?? 9, rank(it) + (it.section === 'Actions' ? 0.5 : 0)));
  return [...found].sort((a, b) => (best.get(a.section) ?? 9) - (best.get(b.section) ?? 9) || a.section.localeCompare(b.section) || rank(a) - rank(b));
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const navigate = useNavigate();
  const { hasPlan, mode, exitDemo, signOut } = useApp();
  const reduce = useReducedMotionSafe();
  const listId = useId();
  const titleId = useId();

  const show = useCallback(() => {
    opener.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setActive(0);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const back = opener.current;
    if (back && document.contains(back)) requestAnimationFrame(() => back.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    const onOpen = () => show();
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (open) close();
        else show();
      } else if (e.key === '/' && !typing && !open && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, show, close]);

  // Keep the page still underneath, and put the cursor in the search field.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => navigate(to);
    const screens = DESTINATIONS.filter((d) => hasPlan || d.group === 'account').map<Item>((d) => ({
      id: `screen-${d.to}`,
      label: d.label,
      hint: d.hint,
      icon: d.icon,
      section: GROUP_LABEL[d.group],
      run: go(d.to),
      fields: [d.label, d.hint, ...d.keywords],
    }));
    const actions = hasPlan
      ? QUICK_ACTIONS.map<Item>((a) => ({
          id: `action-${a.id}`,
          label: a.label,
          hint: a.hint,
          icon: a.icon,
          section: 'Actions',
          run: go(a.to),
          fields: [a.label, a.hint, ...a.keywords],
        }))
      : ([
          {
            id: 'action-start',
            label: 'Build my plan',
            hint: 'Set up your goals, courses and shifts',
            icon: 'arrow-right',
            section: 'Actions',
            run: go('/start'),
            fields: ['build', 'start', 'setup', 'onboarding'],
          },
        ] satisfies Item[]);
    const session: Item[] = [];
    if (mode === 'demo') {
      session.push({ id: 'exit-demo', label: 'Exit the demo', hint: 'Leave Priya’s sample semester', icon: 'logout', section: 'Account', run: exitDemo, fields: ['exit', 'demo', 'leave'] });
    } else if (mode === 'signedIn') {
      session.push({ id: 'sign-out', label: 'Sign out', hint: 'You can sign back in any time', icon: 'logout', section: 'Account', run: () => void signOut(), fields: ['sign out', 'log out', 'logout'] });
    }
    return [...actions, ...screens, ...session];
  }, [hasPlan, mode, navigate, exitDemo, signOut]);

  const results = useMemo(() => ranked(query, items.filter((it) => matches(query, it.fields))), [items, query]);
  const safeActive = Math.min(active, Math.max(results.length - 1, 0));

  // Keep the active row in view while arrowing through.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${safeActive}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [safeActive]);

  function choose(item: Item | undefined) {
    if (!item) return;
    setOpen(false);
    item.run();
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((n) => (results.length ? (Math.min(n, results.length - 1) + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((n) => (results.length ? (Math.min(n, results.length - 1) - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[safeActive]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      e.preventDefault(); // focus stays in the field; arrows move through the list
    }
  }

  let lastSection = '';
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" data-lenis-prevent>
          <motion.div
            className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={close}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="relative w-full max-w-xl overflow-hidden rounded-panel border border-line bg-paper-raised shadow-float"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.14 } }}
            transition={{ type: 'spring', duration: 0.38, bounce: 0.12 }}
          >
            <h2 id={titleId} className="sr-only">
              Search Juggle
            </h2>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Icon name="search" size={20} className="shrink-0 text-ink-muted" />
              <input
                ref={input}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={results[safeActive] ? `${listId}-${safeActive}` : undefined}
                aria-autocomplete="list"
                aria-label="Search screens and actions"
                placeholder="Search screens and actions"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKeyDown}
                className="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button type="button" onClick={close} className="kbd shrink-0 cursor-pointer" aria-label="Close search">
                Esc
              </button>
            </div>
            <ul ref={list} id={listId} role="listbox" aria-label="Results" className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-2">
              {results.length === 0 ? (
                <li className="px-3 py-8 text-center text-ink-soft" role="presentation">
                  Nothing matches “{query}”. Try a word like “shifts”, “marks” or “interview”.
                </li>
              ) : null}
              {results.map((it, i) => {
                const heading = it.section !== lastSection ? it.section : null;
                lastSection = it.section;
                const isActive = i === safeActive;
                return (
                  <li key={it.id} role="presentation">
                    {heading ? (
                      <p className="px-3 pt-3 pb-1.5 text-xs font-semibold text-ink-muted" aria-hidden="true">
                        {heading}
                      </p>
                    ) : null}
                    <div
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={isActive}
                      data-index={i}
                      onMouseMove={() => setActive(i)}
                      onClick={() => choose(it)}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-control px-3 py-2 transition-colors duration-100 ${
                        isActive ? 'bg-brand-700 text-white' : 'text-ink'
                      }`}
                    >
                      <Icon name={it.icon} size={18} className={`shrink-0 ${isActive ? 'text-white' : 'text-ink-muted'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{it.label}</span>
                        <span className={`block truncate text-sm ${isActive ? 'text-brand-100' : 'text-ink-muted'}`}>{it.hint}</span>
                      </span>
                      {isActive ? <Icon name="corner-down-left" size={16} className="shrink-0 text-brand-100" /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden items-center gap-4 border-t border-line bg-paper px-4 py-2.5 text-xs text-ink-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <span className="kbd">↑</span>
                <span className="kbd">↓</span> move
              </span>
              <span className="flex items-center gap-1.5">
                <span className="kbd">Enter</span> open
              </span>
              <span className="flex items-center gap-1.5">
                <span className="kbd">Esc</span> close
              </span>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
