import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../lib/appState';
import { useReminders } from './reminders/useReminders';
import { isUsingMocks, mockedFunctions, subscribeMockUsage } from '../lib/engine';
import { TAB_DESTINATIONS, isActivePath } from '../lib/nav';
import { Logo, LogoMark } from './brand/Logo';
import { SmoothScroll, useReducedMotionSafe } from './motion';
import { CommandPalette, openSearch, shortcutLabel } from './nav/CommandPalette';
import { NavLinks } from './nav/NavLinks';
import { WellbeingHost } from './wellbeing/WellbeingHost';
import { Banner, Button, ButtonLink, Icon } from './ui';

/**
 * Dev-only marker when a screen runs on preview mocks instead of teammates' real code. A small dot
 * in the bottom corner (the full note is in its tooltip), so it never sits in the navigation.
 */
function PreviewBadge() {
  const usingMocks = useSyncExternalStore(subscribeMockUsage, isUsingMocks, () => false);
  if (!import.meta.env.DEV || !usingMocks) return null;
  return (
    <span
      className="pointer-events-auto fixed right-3 bottom-20 z-20 inline-flex h-6 items-center gap-1.5 rounded-full bg-ink/80 px-2.5 text-[11px] font-medium text-white/90 backdrop-blur-sm lg:bottom-3"
      title={`Dev only. Using preview mocks for: ${mockedFunctions().join(', ')}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-highlight" />
      Dev preview
    </span>
  );
}

/** The search field look-alike that opens search (Ctrl K). */
function SearchButton({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openSearch}
      className={`flex h-10 w-full items-center gap-2.5 rounded-control border border-line bg-paper-raised px-3 text-left text-[14.5px] text-ink-muted shadow-card transition-colors duration-150 hover:border-line-strong hover:text-ink-soft ${className}`}
    >
      <Icon name="search" size={17} className="shrink-0" />
      <span className="flex-1 max-xl:in-[aside]:sr-only">Search</span>
      <span className="kbd max-xl:in-[aside]:hidden" aria-hidden="true">
        {shortcutLabel()}
      </span>
      <span className="sr-only">(shortcut {shortcutLabel()})</span>
    </button>
  );
}

/** Who's using Juggle right now: demo (with Exit) or the signed-in account (with Sign out). */
function SessionCard({ onAction }: { onAction?: () => void }) {
  const { mode, exitDemo, signOut, user } = useApp();
  if (mode === 'demo') {
    return (
      <div className="flex items-center gap-3 rounded-control border border-dashed border-line-strong px-3 py-2">
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink-soft">
          <span className="block font-semibold text-ink">Demo data</span>
          Priya’s semester, not saved
        </p>
        <button
          type="button"
          onClick={() => {
            onAction?.();
            exitDemo();
          }}
          className="inline-flex h-9 shrink-0 items-center rounded-control px-2.5 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50"
        >
          Exit demo
        </button>
      </div>
    );
  }
  if (mode === 'signedIn') {
    return (
      <div className="flex items-center gap-2 px-1">
        <span className="min-w-0 flex-1 truncate text-sm text-ink-soft" title={user?.email ?? undefined}>
          {user?.email ?? 'Signed in'}
        </span>
        <button
          type="button"
          onClick={() => {
            onAction?.();
            void signOut();
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-sm font-medium text-ink-soft transition-colors hover:bg-paper-sunk hover:text-ink"
        >
          <Icon name="logout" size={16} />
          Sign out
        </button>
      </div>
    );
  }
  return null;
}

/**
 * Desktop: every screen in a sidebar, grouped, with search and the main action on top. From 1024 to
 * 1279 px it folds to a 72 px icon rail (labels stay for screen readers and as tooltips), so the
 * week grid keeps its room.
 */
function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col border-r border-line bg-paper lg:flex xl:w-64">
      <div className="flex h-16 items-center justify-center px-3 xl:justify-between xl:px-5">
        <Link to="/" className="inline-flex items-center rounded-lg px-1 py-1 xl:-ml-1" aria-label="Juggle home">
          <span className="xl:hidden">
            <LogoMark size={30} />
          </span>
          <span className="hidden xl:block">
            <Logo size={28} />
          </span>
        </Link>
      </div>
      <div className="space-y-2 px-3 xl:px-4">
        <SearchButton className="max-xl:justify-center max-xl:px-0" />
        <ButtonLink
          to="/week?add=1"
          fullWidth
          size="sm"
          icon={<Icon name="plus" size={17} />}
          title="Something came up"
          className="h-10 min-h-10 max-xl:px-0 max-xl:[&>span]:sr-only"
        >
          Something came up
        </ButtonLink>
      </div>
      <nav aria-label="Main" className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-4" data-lenis-prevent>
        <NavLinks variant="sidebar" indicatorId="sidebar-indicator" />
      </nav>
      <div className="border-t border-line p-3">
        <div className="hidden xl:block">
          <SessionCard />
        </div>
        <SessionRail />
      </div>
    </aside>
  );
}

/** The icon rail's account button: Exit demo or Sign out. */
function SessionRail() {
  const { mode, exitDemo, signOut } = useApp();
  if (mode !== 'demo' && mode !== 'signedIn') return null;
  const label = mode === 'demo' ? 'Exit demo' : 'Sign out';
  return (
    <button
      type="button"
      onClick={() => (mode === 'demo' ? exitDemo() : void signOut())}
      title={label}
      aria-label={label}
      className="grid h-10 w-full place-items-center rounded-control text-ink-soft transition-colors hover:bg-paper-sunk hover:text-ink xl:hidden"
    >
      <Icon name="logout" size={18} />
    </button>
  );
}

/** Phones and tablets: the logo, search and (before a plan exists) the public links. */
function TopBar({ withPlan }: { withPlan: boolean }) {
  const { pathname } = useLocation();
  // Before a plan exists (landing, pricing, setup) the bar is pen blue, like the brand.
  const link = 'hidden min-h-11 items-center rounded-control px-3 text-brand-100 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex';
  const strong = 'inline-flex min-h-11 items-center rounded-control px-4 font-semibold text-ink bg-highlight transition-colors hover:bg-highlight-soft';
  return (
    <header
      className={`sticky top-0 z-30 pt-[env(safe-area-inset-top)] ${
        withPlan ? 'border-b border-line bg-paper/85 backdrop-blur-md lg:hidden' : 'on-brand bg-brand-700 text-white shadow-[0_1px_0_rgb(255_255_255/0.08)]'
      }`}
    >
      <div className={`mx-auto flex h-14 items-center justify-between gap-3 px-4 sm:h-16 ${withPlan ? '' : 'max-w-6xl sm:px-6'}`}>
        <Link to="/" className="-ml-1 inline-flex min-h-11 items-center rounded-lg px-1" aria-label="Juggle home">
          <Logo size={26} tone={withPlan ? 'ink' : 'onBrand'} />
        </Link>
        <div className="flex items-center gap-1">
          {withPlan ? (
            <button
              type="button"
              onClick={openSearch}
              className="inline-flex h-11 w-11 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-paper-sunk hover:text-ink"
              aria-label="Search"
            >
              <Icon name="search" size={20} />
            </button>
          ) : (
            <nav aria-label="Site" className="flex items-center gap-1 text-[14.5px]">
              {pathname === '/' ? (
                <a href="#how-title" className={link}>
                  How it works
                </a>
              ) : null}
              <Link to="/pricing" className={link}>
                Pricing
              </Link>
              <Link to="/privacy" className={link}>
                Privacy
              </Link>
              {pathname === '/' ? (
                <a href="#sign-in" className={`${strong} ml-1`}>
                  Sign in
                </a>
              ) : (
                <Link to="/" className={`${strong} ml-1`}>
                  Home
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}

/** Phones: five main screens and "Menu", which opens every other screen. */
function TabBar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const { pathname } = useLocation();
  const inTabs = TAB_DESTINATIONS.some((d) => isActivePath(d.to, pathname));
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper-raised/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-6">
        {TAB_DESTINATIONS.map((d) => (
          <li key={d.to}>
            <NavLink
              to={d.to}
              end={d.to === '/'}
              className={({ isActive }) =>
                `relative flex min-h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors max-[359px]:text-[9.5px] ${
                  isActive ? 'text-brand-800' : 'text-ink-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <motion.span
                      layoutId="tab-indicator"
                      aria-hidden="true"
                      className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand-700"
                      transition={{ type: 'spring', duration: 0.4, bounce: 0.18 }}
                    />
                  ) : null}
                  <Icon name={d.icon} size={22} />
                  {d.tabLabel ?? d.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onMenu}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            className={`relative flex min-h-15 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors max-[359px]:text-[9.5px] ${
              !inTabs || menuOpen ? 'text-brand-800' : 'text-ink-muted'
            }`}
          >
            {!inTabs ? <span aria-hidden="true" className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand-700" /> : null}
            <Icon name="menu" size={22} />
            Menu
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Phones: every screen, grouped, in a sheet that slides up. */
function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reduce = useReducedMotionSafe();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const id = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('h2')?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
        if (f.length === 0) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      const back = opener.current;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" data-lenis-prevent>
          <motion.div
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="menu-title"
            className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[24px] bg-paper shadow-float"
            initial={reduce ? { opacity: 0 } : { y: '100%' }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: '100%' }}
            transition={{ type: 'tween', ease: [0.32, 0.72, 0, 1], duration: 0.42 }}
          >
            <div className="flex items-center justify-between px-5 pt-3">
              <span aria-hidden="true" className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong" />
              <h2 id="menu-title" tabIndex={-1} className="pt-3 font-display text-2xl font-extrabold text-ink focus:outline-none">
                Everything in Juggle
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="-mr-2 mt-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-ink-soft hover:bg-paper-sunk"
                aria-label="Close menu"
              >
                <Icon name="x" size={20} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
              <SearchButton className="mb-6 h-12" />
              <NavLinks variant="menu" onNavigate={onClose} indicatorId="menu-indicator" />
              <div className="mt-8">
                <SessionCard onAction={onClose} />
              </div>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * App shell. With a plan: a sidebar on desktop; a top bar, a tab bar and a full menu on phones,
 * plus search (Ctrl K) everywhere. Without a plan (landing, setup): a slim top bar.
 */
export function Layout({ children }: { children: ReactNode }) {
  const { hasPlan, mode, exitDemo, saveStatus, saveError, retrySave, state } = useApp();
  useReminders(state);
  const { pathname, search } = useLocation();
  // The menu belongs to the screen it was opened on, so going anywhere else closes it.
  const here = pathname + search;
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menuOpen = menuAt === here;
  const closeMenu = useCallback(() => setMenuAt(null), []);

  // Search opened from inside the menu replaces it.
  useEffect(() => {
    const close = () => setMenuAt(null);
    window.addEventListener('juggle:open-search', close);
    return () => window.removeEventListener('juggle:open-search', close);
  }, []);

  const notices =
    (mode === 'demo' && hasPlan) || saveStatus === 'error' ? (
      <div className="space-y-2 pb-2">
        {mode === 'demo' && hasPlan ? (
          <p data-demo-note className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-control border border-dashed border-line-strong px-3 py-2 text-sm text-ink-soft lg:hidden">
            <span>
              <span className="font-semibold text-ink">Demo data.</span> Priya’s semester, nothing is saved.
            </span>
            <button type="button" onClick={exitDemo} className="font-semibold text-brand-800 underline underline-offset-2">
              Exit demo
            </button>
          </p>
        ) : null}
        {saveStatus === 'error' ? (
          <Banner
            tone="warning"
            title="Not saved yet"
            action={
              <Button variant="secondary" size="sm" onClick={retrySave}>
                Try again
              </Button>
            }
          >
            {saveError ?? "Couldn't save your latest change."} Your changes are kept on this screen.
          </Banner>
        ) : null}
      </div>
    ) : null;

  return (
    <div className="min-h-dvh">
      <SmoothScroll />
      <PreviewBadge />
      <WellbeingHost />
      <CommandPalette />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-paper-raised focus:px-4 focus:py-3 focus:font-medium"
      >
        Skip to content
      </a>

      <div className={hasPlan ? 'lg:flex' : ''}>
        {hasPlan ? <Sidebar /> : null}
        <div className="min-w-0 flex-1">
          <TopBar withPlan={hasPlan} />
          <main
            id="main"
            tabIndex={-1}
            className={`mx-auto w-full px-4 sm:px-6 ${
              // This week is a full calendar with its own side panel: it takes the whole screen width.
              hasPlan ? `${pathname === '/week' ? 'max-w-none lg:px-5' : 'max-w-5xl lg:px-10'} pt-5 pb-32 lg:pt-10 lg:pb-16` : pathname === '/' ? 'max-w-6xl pb-16' : 'max-w-5xl pt-6 pb-16'
            }`}
          >
            {notices}
            {/* A short rise between screens (keyed by the first path segment, so /import/posting doesn't remount /import). */}
            <div key={pathname.split('/')[1] ?? ''} className="animate-page">
              {children}
            </div>
          </main>
        </div>
      </div>

      {hasPlan ? (
        <>
          <TabBar onMenu={() => setMenuAt(here)} menuOpen={menuOpen} />
          <MenuSheet open={menuOpen} onClose={closeMenu} />
        </>
      ) : null}
    </div>
  );
}
