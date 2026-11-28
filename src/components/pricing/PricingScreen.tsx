import { useEffect, useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { recordUpgradeIntent, startCheckout, type UpgradeIntentResponse } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { nowIso } from '../../lib/format';
import { allowedRedirect, leaveTo } from '../settings/links';
import { ActionError } from '../settings/shared';
import { UnusableAnswer, useAction } from '../settings/useAction';
import { Reveal } from '../motion';
import { Banner, Button, ButtonLink, Icon, PageHeader, type IconName } from '../ui';

type Billing = 'yearly' | 'monthly';

const PILOT_TEXT = 'Everything in Pro is free during the pilot.';

// On the pen-blue Pro card, the main action is white (blue on blue would vanish) and keyboard focus
// shows in yellow so it stays visible.
const HIGHLIGHT_BUTTON = 'bg-white! text-brand-800! shadow-card! hover:bg-brand-50! active:bg-brand-100!';
const ON_BLUE_FOCUS = 'focus-visible:outline-highlight!';

/**
 * The browser can't see PILOT_UNLOCK, so the pilot is treated as on unless the upgrade-intent
 * response says otherwise.
 */
function wantsCheckout(res: Partial<UpgradeIntentResponse> | null | undefined): boolean {
  return res?.checkout === true || res?.pilotUnlock === false;
}

function validTime(v: unknown): string | null {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** `/pricing`: Free, Pro and the career-centre licence. The pilot records interest; payments are test mode only. */
const CHECKOUT_NOTICE: Record<string, { tone: 'success' | 'info'; text: string }> = {
  success: { tone: 'success', text: 'Test payment done. No real money moved. Your plan turns Pro once Stripe confirms it.' },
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

export function PricingScreen() {
  const { mode, user } = useApp();
  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Plans"
        title="Free during the pilot"
        lead="Telling us you'd pay for Pro shows us it's worth building. Nothing is charged."
      />
      <CheckoutReturn />
      {/* The three plans arrive one after another; Pro, the one we're asking about, is in pen blue. */}
      <div className="grid items-start gap-4 md:grid-cols-3">
        <Reveal className="md:h-full">
          <PlanCard
            name="Free"
            icon="heart"
            price={<Price amount="CA$0" />}
            features={[
              'Crunch Radar, week plan and every rebalance, with undo',
              '3 AI explanations a week, then plain template ones',
              '5 syllabus readings a term',
              'Export and delete any time',
            ]}
          />
        </Reveal>
        <Reveal className="md:h-full" delay={80}>
          {/* Remounts per account, so a message or choice never carries over. */}
          <ProCard key={`${mode}:${user?.id ?? ''}`} />
        </Reveal>
        <Reveal className="md:h-full" delay={160}>
          <PlanCard
            name="Career centre"
            icon="users"
            price={<Price amount="About CA$8" per="per student per year" />}
            features={[
              'Everything in Pro for your students',
              'Group dashboard: totals only, opt-in, 10 or more students',
            ]}
            footer={
              <ButtonLink to="/settings" variant="secondary" fullWidth>
                Create a group in Settings
              </ButtonLink>
            }
          />
        </Reveal>
      </div>
      <p className="mt-6 max-w-prose text-sm text-ink-muted">
        Prices are the plan for after the pilot. Payments run in test mode only: no real card is charged.
      </p>
    </div>
  );
}

function Price({ amount, per, featured = false }: { amount: string; per?: string; featured?: boolean }) {
  return (
    <p className={featured ? 'text-white' : 'text-ink'}>
      <span className="nums font-display text-[52px] leading-none font-black tracking-[-0.04em]">{amount}</span>
      {per ? <span className={`text-sm ${featured ? 'text-brand-100' : 'text-ink-soft'}`}> {per}</span> : null}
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

function ProCard() {
  const { mode, state, updateState } = useApp();
  const groupId = useId();
  const [billing, setBilling] = useState<Billing>('yearly');
  // Also remembers the tap for a signed-in student who has no plan yet.
  const [recorded, setRecorded] = useState(false);
  const { busy, error, setError, run } = useAction();

  const paid = mode === 'signedIn' && (state?.tier === 'pro' || state?.tier === 'licensed');
  const intent = mode === 'signedIn' && (recorded || !!state?.upgradeIntentAt);

  function upgrade() {
    void run(
      'upgrade',
      async (signal) => {
        const res = await recordUpgradeIntent({ signal });
        const at = validTime(res?.upgradeIntentAt) ?? nowIso();
        if (!signal.aborted) {
          updateState((s) => ({ ...s, upgradeIntentAt: at }));
          setRecorded(true);
        }
        if (!wantsCheckout(res)) return null;
        const checkout = await startCheckout(billing, { signal });
        const url = allowedRedirect(checkout?.url, 'checkout.stripe.com');
        if (!url) throw new UnusableAnswer("The checkout link didn't look right, so Juggle didn't open it.");
        return url;
      },
      (url) => {
        if (url) leaveTo(url);
      },
    );
  }

  const options: { value: Billing; label: string }[] = [
    { value: 'yearly', label: 'CA$39 a year' },
    { value: 'monthly', label: 'CA$5.99 a month' },
  ];

  return (
    <PlanCard
      name="Pro"
      icon="bolt"
      featured
      price={
        billing === 'yearly' ? <Price featured amount="CA$39" per="per year" /> : <Price featured amount="CA$5.99" per="per month" />
      }
      badge={<span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold text-white">Test payments only</span>}
      features={['Everything in Free', 'AI explanations without the weekly limit', 'Syllabus readings without the term limit']}
      footer={
        <div className="space-y-3">
          <fieldset className="space-y-2" disabled={busy !== null}>
            <legend className="mb-2 text-sm font-medium text-white">Billing</legend>
            {options.map((o) => (
              <label
                key={o.value}
                className={`pressable flex min-h-11 cursor-pointer items-center gap-3 rounded-control border-2 px-4 ${
                  billing === o.value ? 'border-white bg-white text-brand-900' : 'border-white/35 bg-white/8 text-white hover:border-white/70'
                }`}
              >
                <input
                  type="radio"
                  name={groupId}
                  value={o.value}
                  checked={billing === o.value}
                  onChange={() => setBilling(o.value)}
                  className={`h-5 w-5 accent-brand-700 ${ON_BLUE_FOCUS}`}
                />
                <span className="nums font-semibold">{o.label}</span>
              </label>
            ))}
          </fieldset>

          {mode === 'signedIn' ? (
            paid ? (
              <Banner tone="success">
                {state?.tier === 'licensed' ? 'Your career centre covers Pro for you.' : "You're on Pro."}
              </Banner>
            ) : (
              <>
                {intent ? (
                  <Banner tone="success" title="Thanks, your interest is recorded">
                    {PILOT_TEXT}
                  </Banner>
                ) : null}
                {!intent || error ? (
                  <Button
                    fullWidth
                    variant={intent ? 'secondary' : 'primary'}
                    className={`${ON_BLUE_FOCUS} ${intent ? '' : HIGHLIGHT_BUTTON}`}
                    onClick={upgrade}
                    loading={busy !== null}
                    loadingText="One moment…"
                  >
                    {intent ? 'Try again' : "Tell us you'd pay for Pro"}
                  </Button>
                ) : null}
              </>
            )
          ) : mode === 'demo' ? (
            <p className="text-sm text-brand-100">Upgrading is off in the demo, and nothing is recorded. {PILOT_TEXT}</p>
          ) : (
            <>
              <p className="text-sm text-brand-100">{PILOT_TEXT} Sign in to tell us you&apos;d pay for it later.</p>
              <ButtonLink to="/" fullWidth className={`${ON_BLUE_FOCUS} ${HIGHLIGHT_BUTTON}`}>
                Sign in
              </ButtonLink>
            </>
          )}
          <ActionError message={error} onDismiss={() => setError(null)} />
        </div>
      }
    />
  );
}
