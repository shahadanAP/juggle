import { useSyncExternalStore, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../lib/appState';
import { isUsingMocks, mockedFunctions, subscribeMockUsage } from '../lib/engine';
import { Logo } from './brand/Logo';
import { WellbeingHost } from './wellbeing/WellbeingHost';
import { Banner, Button, Icon, type IconName } from './ui';

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/week', label: 'Week', icon: 'calendar' },
  { to: '/pipeline', label: 'Pipeline', icon: 'briefcase' },
  { to: '/grades', label: 'Grades', icon: 'chart' },
  { to: '/more', label: 'More', icon: 'more' },
];

/** Dev-only badge: shows when a screen is running on preview mocks instead of teammates' real code. */
function PreviewBadge() {
  const usingMocks = useSyncExternalStore(subscribeMockUsage, isUsingMocks, () => false);
  if (!import.meta.env.DEV || !usingMocks) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-dashed border-tight-line bg-tight-bg px-2 py-1 text-xs font-medium text-tight"
      title={`Dev only. Using preview mocks for: ${mockedFunctions().join(', ')}`}
    >
      <Icon name="sparkle" size={14} />
      Preview data
    </span>
  );
}

function navClass({ isActive }: { isActive: boolean }) {
  return `inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-medium transition-colors ${
    isActive ? 'bg-brand-700 text-white shadow-card' : 'text-ink-soft hover:bg-brand-50 hover:text-brand-800'
  }`;
}

/**
 * App shell: header with brand (and desktop nav), demo/save banners, page content, and a bottom
 * nav on phones. Navigation appears only once the student has a plan (demo or signed in).
 */
export function Layout({ children }: { children: ReactNode }) {
  const { hasPlan, mode, exitDemo, saveStatus, saveError, retrySave } = useApp();
  const { pathname } = useLocation();

  return (
    <div className="min-h-dvh">
      <WellbeingHost />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-paper-raised focus:px-4 focus:py-3 focus:font-medium"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
          <Link to="/" className="-ml-1 inline-flex min-h-11 items-center rounded-lg px-1" aria-label="Juggle home">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <PreviewBadge />
            {hasPlan ? (
              <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
                {NAV.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navClass}>
                    <Icon name={item.icon} size={18} />
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            ) : null}
          </div>
        </div>
      </header>

      {mode === 'demo' || saveStatus === 'error' ? (
        <div className="mx-auto max-w-5xl space-y-2 px-4 pt-3">
          {mode === 'demo' ? (
            <Banner
              tone="info"
              action={
                <Button variant="ghost" size="sm" onClick={exitDemo}>
                  Exit demo
                </Button>
              }
            >
              <span className="font-semibold text-ink">Demo data.</span>{' '}
              <Link to="/" onClick={exitDemo} className="font-medium text-brand-800 underline underline-offset-2">
                Sign in
              </Link>{' '}
              to make your own plan.
            </Banner>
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
      ) : null}

      <main id="main" tabIndex={-1} className={`mx-auto w-full max-w-5xl px-4 pt-6 ${hasPlan ? 'pb-28 sm:pb-12' : 'pb-12'}`}>
        {/* A quick fade between screens (keyed by the first path segment, so /import/posting doesn't remount /import). */}
        <div key={pathname.split('/')[1] ?? ''} className="animate-page">
          {children}
        </div>
      </main>

      {hasPlan ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm sm:hidden"
        >
          <ul className="grid grid-cols-5">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                      isActive ? 'text-brand-800' : 'text-ink-muted'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors ${isActive ? 'bg-brand-700 text-white' : ''}`}
                      >
                        <Icon name={item.icon} size={20} />
                      </span>
                      {item.label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
