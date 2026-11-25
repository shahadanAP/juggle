import { useNavigate } from 'react-router-dom';
import { SignInPanel } from '../components/auth/SignInPanel';
import { Banner, Button, ButtonLink, Card, Icon, StatusBadge } from '../components/ui';
import { useApp } from '../lib/appState';
import type { LoadStatus } from '../types';

const EXAMPLE_WEEKS: { week: string; dates: string; needed: number; free: number; status: LoadStatus; est?: boolean; flag?: string }[] = [
  { week: 'Week 6', dates: 'Oct 12 – 18', needed: 26, free: 42, status: 'green' },
  { week: 'Week 7', dates: 'Oct 19 – 25', needed: 39, free: 42, status: 'amber' },
  { week: 'Week 8', dates: 'Oct 26 – Nov 1', needed: 47, free: 40, status: 'red', est: true, flag: 'Oct 29' },
];

const BAR: Record<LoadStatus, string> = { green: 'bg-ok', amber: 'bg-tight', red: 'bg-over' };

/** A static, labelled example of the Crunch Radar so new visitors see what they get. */
function RadarExample() {
  return (
    <figure className="rounded-2xl border border-line bg-paper-raised p-4 shadow-[0_8px_24px_-18px_rgb(29_36_34/0.3)]">
      <figcaption className="mb-3 flex items-center justify-between text-xs font-bold text-ink-muted">
        <span>Example: Crunch Radar</span>
        <span>14+ days ahead</span>
      </figcaption>
      <ul className="space-y-3">
        {EXAMPLE_WEEKS.map((w) => {
          const pct = Math.round((w.needed / w.free) * 100);
          return (
            <li key={w.week} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">
                  <span className="font-bold text-ink">{w.week}</span>
                  <span className="text-ink-muted"> · {w.dates}</span>
                  {w.est ? (
                    <span className="ml-2 rounded border border-line-strong px-1 text-xs text-ink-muted">est.</span>
                  ) : null}
                </p>
                <StatusBadge status={w.status} size="sm" />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-paper-sunk" aria-hidden="true">
                <div className={`h-full rounded-full ${BAR[w.status]}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
              <p className="nums text-xs text-ink-soft">
                {pct}% · {w.needed} h needed / {w.free} h free
                {w.flag ? <span className="ml-1.5">⚡ 2 items due {w.flag}</span> : null}
              </p>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

const POINTS: { icon: 'alert' | 'refresh' | 'lock'; title: string; text: string }[] = [
  { icon: 'alert', title: 'Sees crunch weeks early', text: 'Deadlines and your usual shifts, forecast at least 14 days ahead.' },
  { icon: 'refresh', title: 'Replans when life happens', text: 'Add an interview or a shift and see exactly what moved, and why.' },
  { icon: 'lock', title: 'Your time stays yours', text: 'Sleep and protected time are never used. Export or delete in one click.' },
];

/** Landing page: what Juggle does, "Try the demo", and sign-in. Also the "signed in, no plan yet" home. */
export function Landing() {
  const { mode, user, startDemo, demoStatus, signOut } = useApp();
  const navigate = useNavigate();

  async function onDemo() {
    if (await startDemo()) navigate('/');
  }

  const demoButton = (
    <Button
      variant={mode === 'signedIn' ? 'secondary' : 'primary'}
      onClick={onDemo}
      loading={demoStatus === 'loading'}
      loadingText="Loading demo…"
      icon={<Icon name="arrow-right" size={18} />}
    >
      Try the demo
    </Button>
  );

  return (
    <div className="animate-rise">
      <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
        <section aria-labelledby="hero-title" className="space-y-6 pt-2">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-paper-raised px-3 py-1 text-sm font-bold text-brand-800">
            For students who work and study
          </p>
          <h1 id="hero-title" className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl">
            Classes, shifts and applications in one calm plan.
          </h1>
          <p className="max-w-prose text-lg text-ink-soft">
            Juggle reads your syllabi and rosters, spots overloaded weeks before they arrive, and replans when something
            changes. Every change is explained, and you can undo it.
          </p>

          {mode === 'signedIn' ? (
            <Card tone="quiet">
              <p className="text-ink">
                You&apos;re signed in{user?.email ? <> as <span className="font-bold break-all">{user.email}</span></> : null}.
                Set up your semester to see your first forecast.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <ButtonLink to="/start" icon={<Icon name="arrow-right" size={18} />}>
                  Build my plan
                </ButtonLink>
                {demoButton}
                <Button variant="ghost" onClick={() => void signOut()}>
                  Sign out
                </Button>
              </div>
            </Card>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {demoButton}
              <p className="text-sm text-ink-muted">Priya&apos;s semester. No account needed, nothing saved.</p>
            </div>
          )}

          {demoStatus === 'unavailable' ? (
            <Banner tone="info" title="Demo coming soon">
              Priya&apos;s sample semester isn&apos;t in this build yet. Check back shortly, or sign in to build your own plan.
            </Banner>
          ) : null}
          {demoStatus === 'error' ? (
            <Banner tone="error" title="The demo didn't load">
              Something went wrong loading the sample semester. Try again in a moment.
            </Banner>
          ) : null}

          <RadarExample />
        </section>

        {mode !== 'signedIn' ? (
          <aside className="lg:sticky lg:top-24">
            <SignInPanel />
          </aside>
        ) : null}
      </div>

      <section aria-label="What Juggle does" className="mt-12 grid gap-4 border-t border-line pt-8 sm:grid-cols-3">
        {POINTS.map((p) => (
          <div key={p.title} className="flex gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-800">
              <Icon name={p.icon} />
            </span>
            <div>
              <h2 className="font-bold text-ink">{p.title}</h2>
              <p className="mt-0.5 text-sm text-ink-soft">{p.text}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
