import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { SignInPanel } from '../components/auth/SignInPanel';
import { LogoMark } from '../components/brand/Logo';
import { LoadBar } from '../components/radar/LoadBar';
import { Banner, Button, ButtonLink, Icon, StatusBadge, buttonClasses, type IconName } from '../components/ui';
import { useApp } from '../lib/appState';
import type { LoadStatus } from '../types';

interface SampleWeek {
  week: number;
  dates: string;
  needed: number;
  free: number;
  status: LoadStatus;
  current?: boolean;
  est?: boolean;
  sameDay?: string;
  fix?: string;
  /** Hidden on phones so the preview stays short. */
  wide?: boolean;
}

/** Priya's fall weeks as the radar shows them: hours needed against hours free. */
const SAMPLE_WEEKS: SampleWeek[] = [
  { week: 6, dates: 'Oct 12 – 18', needed: 26, free: 42, status: 'green', current: true },
  { week: 7, dates: 'Oct 19 – 25', needed: 39, free: 42, status: 'amber' },
  {
    week: 8,
    dates: 'Oct 26 – Nov 1',
    needed: 47,
    free: 40,
    status: 'red',
    est: true,
    sameDay: 'Thu Oct 29',
    fix: 'Start FNCE 341 midterm prep in week 7 instead',
  },
  { week: 9, dates: 'Nov 2 – 8', needed: 31, free: 41, status: 'green', wide: true },
];

/** Juggle's own Crunch Radar, drawn with the app's real pieces, inside an app frame. */
function RadarPreview() {
  return (
    <figure
      aria-label="A sample Crunch Radar: week 8 is overloaded, two weeks ahead"
      className="overflow-hidden rounded-panel border border-line bg-paper-raised shadow-float"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-medium text-ink">
          <LogoMark size={20} />
          Crunch Radar
        </span>
        <span className="text-sm text-ink-muted">Priya · Fall 2026</span>
      </div>
      <ol className="divide-y divide-line">
        {SAMPLE_WEEKS.map((w) => {
          const load = w.needed / w.free;
          return (
            <li key={w.week} className={`px-4 py-4 sm:px-5 ${w.wide ? 'hidden sm:block' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className="nums font-semibold text-ink">Week {w.week}</span>
                  <span className="nums text-ink-muted">{w.dates}</span>
                  {w.current ? <span className="font-medium text-brand-800">This week</span> : null}
                  {w.est ? (
                    <span className="inline-flex items-center rounded-md border border-dashed border-line-strong px-1.5 text-xs font-medium text-ink-muted">
                      est.<span className="sr-only"> (estimated from usual shifts)</span>
                    </span>
                  ) : null}
                </p>
                <StatusBadge status={w.status} size="sm" />
              </div>
              <LoadBar load={load} status={w.status} className="mt-3 mr-2" />
              <p className="nums mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-soft">
                <span className="font-semibold text-ink">{Math.round(load * 100)}%</span>
                <span>
                  {w.needed} h needed / {w.free} h free
                </span>
              </p>
              {w.sameDay ? (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-ink">
                  <Icon name="bolt" size={16} className="shrink-0 text-ink-soft" />
                  <span>
                    <span className="sr-only">Same-day deadlines: </span>2 things due {w.sameDay}
                  </span>
                </p>
              ) : null}
              {w.fix ? (
                <p className="mt-3 flex items-start gap-2 rounded-control bg-paper-sunk px-3 py-2 text-sm text-ink">
                  <Icon name="refresh" size={16} className="mt-0.5 shrink-0 text-ink-soft" />
                  <span>
                    <span className="font-medium">Fix:</span> {w.fix}
                  </span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

const POINTS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'upload',
    title: 'Reads what you already have',
    text: 'Syllabus PDFs, roster photos, job postings and your D2L calendar. You check every row before it is saved.',
  },
  { icon: 'refresh', title: 'Replans when life changes', text: 'Add an interview or a shift and see exactly what moved, and why. Every change can be undone.' },
  { icon: 'lock', title: 'Your time stays yours', text: 'Sleep and protected time are never used. Export or delete your data from Settings.' },
];

/** Sends the "Sign in" link to the panel below and puts focus where the visitor can act. */
function goToSignIn(e: MouseEvent<HTMLAnchorElement>) {
  const panel = document.getElementById('sign-in');
  if (!panel) return;
  e.preventDefault();
  const field = panel.querySelector<HTMLInputElement>('input[type="email"]');
  if (field) field.focus();
  else panel.focus();
  if (typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'start' });
}

/** Landing page: what Juggle does, "Try the demo", and sign-in. Also the "signed in, no plan yet" home. */
export function Landing() {
  const { mode, user, startDemo, demoStatus, signOut } = useApp();
  const navigate = useNavigate();
  const signedIn = mode === 'signedIn';

  async function onDemo() {
    if (await startDemo()) navigate('/');
  }

  const demoButton = (
    <Button
      variant={signedIn ? 'secondary' : 'primary'}
      onClick={onDemo}
      loading={demoStatus === 'loading'}
      loadingText="Loading demo…"
      icon={signedIn ? undefined : <Icon name="arrow-right" size={18} />}
    >
      Try the demo
    </Button>
  );

  return (
    <div>
      <section
        aria-labelledby="hero-title"
        className="grid items-center gap-10 pt-4 pb-12 lg:min-h-[calc(100svh-8rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12 lg:pt-8"
      >
        <div className="animate-rise">
          <h1
            id="hero-title"
            className="text-[36px] leading-[1.08] font-semibold tracking-[-0.02em] text-balance text-ink sm:text-5xl sm:tracking-[-0.03em]"
          >
            See overloaded weeks <span className="highlight">14 days</span> before they arrive
          </h1>
          <p className="mt-5 max-w-[36rem] text-lg leading-relaxed text-ink-soft">
            Juggle is a semester planner for students who work. It reads your syllabi and shift rosters, warns you about weeks with more
            work than free time, and replans when something changes. Every change is explained, and you can undo it.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {signedIn ? (
              <>
                <ButtonLink to="/start" icon={<Icon name="arrow-right" size={18} />}>
                  Build my plan
                </ButtonLink>
                {demoButton}
              </>
            ) : (
              <>
                {demoButton}
                <a href="#sign-in" onClick={goToSignIn} className={buttonClasses('secondary')}>
                  Sign in
                </a>
              </>
            )}
          </div>
          {signedIn ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-1 text-sm text-ink-muted">
              <span>
                Signed in{user?.email ? <> as <span className="break-all text-ink-soft">{user.email}</span></> : null}.
              </span>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-11 items-center rounded-control px-1 font-medium text-brand-800 underline decoration-brand-200 underline-offset-4 transition-colors hover:decoration-brand-800"
              >
                Sign out
              </button>
            </p>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">The demo is Priya&apos;s semester. No account needed, nothing saved.</p>
          )}

          {demoStatus === 'unavailable' ? (
            <Banner tone="info" title="Demo coming soon" className="mt-6">
              Priya&apos;s sample semester isn&apos;t in this build yet. Check back shortly, or sign in to build your own plan.
            </Banner>
          ) : null}
          {demoStatus === 'error' ? (
            <Banner tone="error" title="The demo didn't load" className="mt-6">
              Something went wrong loading the sample semester. Try again in a moment.
            </Banner>
          ) : null}
        </div>

        <div className="animate-rise [animation-delay:60ms]">
          <RadarPreview />
        </div>
      </section>

      <section
        aria-labelledby="what-title"
        className={`grid gap-10 border-t border-line pt-12 ${signedIn ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-16'}`}
      >
        <div>
          <h2 id="what-title" className="text-2xl leading-tight font-semibold text-ink">
            What Juggle does
          </h2>
          <ul className={`mt-6 grid gap-6 ${signedIn ? 'sm:grid-cols-3' : ''}`}>
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3">
                <Icon name={p.icon} className="mt-0.5 shrink-0 text-ink-soft" />
                <div>
                  <h3 className="font-semibold text-ink">{p.title}</h3>
                  <p className="mt-1 max-w-prose text-ink-soft">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {signedIn ? null : (
          <div id="sign-in" tabIndex={-1} className="scroll-mt-24 focus:outline-none">
            <SignInPanel />
          </div>
        )}
      </section>
    </div>
  );
}
