import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { managePlan, startCheckout } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { track } from '../../lib/store';
import { allowedRedirect, leaveTo } from '../settings/links';
import { ActionError } from '../settings/shared';
import { UnusableAnswer, useAction } from '../settings/useAction';
import { Reveal } from '../motion';
import { Banner, Button, ButtonLink, Icon, PageHeader, type IconName } from '../ui';

import { AI_USES, OPEN, PAID_PLANS, PLANS, planName, type PaidPlan } from '../../logic/credits';
import { refreshPlan, useEntitlement } from '../../lib/entitlement';
import { CreditMeter } from '../plan/CreditMeter';

// On the pen-blue card, the main action is white (blue on blue would vanish) and keyboard focus
// shows in yellow so it stays visible.
const HIGHLIGHT_BUTTON = 'bg-white! text-brand-800! shadow-card! hover:bg-brand-50! active:bg-brand-100!';
const ON_BLUE_FOCUS = 'focus-visible:outline-highlight!';

const CHECKOUT_NOTICE: Record<string, { tone: 'success' | 'info'; text: string }> = {
  success: { tone: 'success', text: 'Test payment done. No real money moved. Your plan starts once Stripe confirms it.' },
  cancelled: { tone: 'info', text: 'Checkout cancelled. Nothing was charged.' },
};

/** Stripe sends the student back to /pricing?checkout=success|cancelled. Shows it once, then tidies the link. */
function CheckoutReturn() {
  const [params, setParams] = useSearchParams();
  const [notice] = useState(() => CHECKOUT_NOTICE[params.get('checkout') ?? ''] ?? null);
  const [shown, setShown] = useState(notice !== null);
  const returned = params.has('checkout');
  useEffect(() => {
    if (!returned) return;
    // Stripe confirms a moment after the student is back.
    for (const ms of [1500, 5000, 12000]) setTimeout(() => void refreshPlan(), ms);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('checkout');
        return next;
      },
      { replace: true },
    );
  }, [returned, setParams]);
  if (!notice || !shown) return null;
  return (
    <Banner tone={notice.tone} onDismiss={() => setShown(false)}>
      {notice.text}
    </Banner>
  );
}

const FREE_FEATURES = ['Your calendar, deadlines and exams', 'Crunch Radar and every rebalance, with undo', 'Courses, marks and due dates from D2L', 'Applications board, check-ins and weekly review', 'No AI: you add things by hand'];
const AI_FEATURES = ['AI reads outlines, rosters, postings and emails', 'Study style and lessons: how much to study, and how'];

/** `/pricing`: Free and three plans with AI credits. Payments are test mode only. */
export function PricingScreen() {
  const { mode, user } = useApp();
  return (
    <div className="space-y-6">
      <PageHeader kicker="Plans" title="Free to plan. Pay for the AI." lead={OPEN.everyone ? 'Every feature is open to everyone right now. These are the plans it will start with.' : 'Choose how many AI credits you get each month. Plus and Max can also talk with Jot out loud.'} />
      <CheckoutReturn />
      {mode === 'signedIn' ? <CreditMeter /> : null}
      <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Reveal className="h-full">
          <PlanCard name="Free" icon="heart" price={<Price amount="CA$0" per="always" />} features={FREE_FEATURES} footer={<CurrentPlan plan="free" />} />
        </Reveal>
        {PAID_PLANS.map((p, i) => (
          <Reveal key={p} className="h-full" delay={80 * (i + 1)}>
            {/* Remounts per account, so a message never carries over. */}
            <PaidCard key={`${mode}:${user?.id ?? ''}`} plan={p} />
          </Reveal>
        ))}
      </div>
      <section aria-labelledby="uses-title" className="rounded-card border border-line bg-paper-raised p-5 shadow-card sm:p-6">
        <h2 id="uses-title" className="font-display text-2xl font-extrabold text-ink">
          What credits buy
        </h2>
        <ul className="nums mt-3 grid gap-x-10 text-sm sm:grid-cols-2">
          {Object.values(AI_USES).map((u) => (
            <li key={u.label} className="flex justify-between gap-4 border-b border-line py-2.5 text-ink-soft">
              <span>{u.label}</span>
              <span className="shrink-0 font-bold text-ink">{u.credits === 1 ? '1 credit' : `${u.credits} credits`}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-prose text-sm text-ink-muted">
          When AI can&apos;t answer, reading and chat credits are given back. A voice call&apos;s credits are taken when it starts. Credits start again each month and don&apos;t carry over. Planning, replanning and Crunch Radar never use credits.
        </p>
      </section>
      <p className="max-w-prose text-sm text-ink-muted">Payments run in test mode only: no real card is charged.</p>
    </div>
  );
}

function CurrentPlan({ plan }: { plan: 'free' | PaidPlan }) {
  const { mode } = useApp();
  const mine = useEntitlement();
  return mode === 'signedIn' && mine.status === 'ready' && mine.plan === plan ? <p className="text-sm font-semibold text-ink-soft">This is your plan.</p> : null;
}

function Price({ amount, per, featured = false }: { amount: string; per?: string; featured?: boolean }) {
  return (
    <p className={featured ? 'text-white' : 'text-ink'}>
      <span className="nums font-display text-[52px] leading-none font-black tracking-[-0.04em]">{amount}</span>
      {per ? <span className={`mt-1 block text-sm ${featured ? 'text-brand-100' : 'text-ink-soft'}`}>{per}</span> : null}
    </p>
  );
}

function PlanCard({
  name,
  icon,
  price,
  features,
  footer,
  badge,
  featured = false,
}: {
  name: string;
  icon: IconName;
  price: ReactNode;
  features: string[];
  footer?: ReactNode;
  badge?: ReactNode;
  /** Pen blue with white text: the plan the page is asking about. */
  featured?: boolean;
}) {
  return (
    <section
      className={`flex flex-col rounded-card p-5 sm:p-6 md:h-full ${
        featured
          ? 'on-brand bg-brand-700 text-white shadow-float'
          : 'border border-line bg-paper-raised shadow-card'
      }`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Icon name={icon} size={20} className={featured ? 'text-highlight' : 'text-brand-700'} />
          <h2 className={`font-display text-2xl font-extrabold tracking-[-0.02em] ${featured ? 'text-white' : 'text-ink'}`}>{name}</h2>
        </div>
        {badge}
      </div>
      {price}
      <ul className="mt-5 space-y-2.5">
        {features.map((f) => (
          <li key={f} className={`flex items-start gap-2.5 text-sm ${featured ? 'text-white' : 'text-ink-soft'}`}>
            <span
              aria-hidden="true"
              className={`mt-px inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                featured ? 'bg-highlight text-ink' : 'bg-brand-50 text-brand-700'
              }`}
            >
              <Icon name="check" size={13} />
            </span>
            <span>{f}</span>
          </li>
        ))}
      </ul>
      {footer ? <div className="mt-6">{footer}</div> : null}
    </section>
  );
}

function PaidCard({ plan }: { plan: PaidPlan }) {
  const { mode } = useApp();
  const mine = useEntitlement();
  const { busy, error, setError, run } = useAction();
  const { name, price, credits, voice } = PLANS[plan];
  const messages = Math.floor(credits / AI_USES.chat.credits);
  const featured = plan === 'plus';
  const look = featured ? `${ON_BLUE_FOCUS} ${HIGHLIGHT_BUTTON}` : '';

  const go = (url: (signal: AbortSignal) => Promise<{ url: string }>, host: string) =>
    void run(
      plan,
      async (signal) => {
        const link = allowedRedirect((await url(signal))?.url, host);
        if (!link) throw new UnusableAnswer("The link didn't look right, so Juggle didn't open it.");
        return link;
      },
      leaveTo,
    );
  const choose = () => {
    void track('upgrade_started', { plan });
    go((signal) => startCheckout(plan, { signal }), 'checkout.stripe.com');
  };

  return (
    <PlanCard
      name={name}
      icon="bolt"
      featured={featured}
      price={<Price featured={featured} amount={`CA$${price}`} per="a month" />}
      features={[`${credits} AI credits a month`, voice ? `About ${messages} messages to Jot, or ${Math.floor(credits / AI_USES.voice.credits)} voice calls` : `About ${messages} messages to Jot`, voice ? 'Jot by chat and voice' : 'Jot by chat (no voice calls)', ...AI_FEATURES, 'Everything in Free']}
      footer={
        <div className="space-y-3">
          {mode === 'demo' ? (
            <p className={`text-sm ${featured ? 'text-brand-100' : 'text-ink-soft'}`}>Plans need an account. The demo can&apos;t buy one.</p>
          ) : mode !== 'signedIn' ? (
            <ButtonLink to="/" fullWidth variant={featured ? 'primary' : 'secondary'} className={look}>
              Sign in to choose
            </ButtonLink>
          ) : mine.plan === 'dev' ? (
            <p className={`text-sm ${featured ? 'text-brand-100' : 'text-ink-soft'}`}>Your developer account already has everything.</p>
          ) : mine.plan === 'free' || mine.dev ? (
            <Button fullWidth variant={featured ? 'primary' : 'secondary'} className={look} loading={busy !== null} loadingText="One moment…" disabled={mine.status === 'loading'} onClick={choose}>
              Choose {name}
            </Button>
          ) : mine.plan === plan ? (
            <Button fullWidth variant="secondary" loading={busy !== null} loadingText="One moment…" onClick={() => go((signal) => managePlan({ signal }), 'billing.stripe.com')}>
              Manage plan
            </Button>
          ) : (
            <p className={`text-sm ${featured ? 'text-brand-100' : 'text-ink-soft'}`}>You&apos;re on {planName(mine.plan)}. Change it from Manage plan.</p>
          )}
          <ActionError message={error} onDismiss={() => setError(null)} />
        </div>
      }
    />
  );
}
