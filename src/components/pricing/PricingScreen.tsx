import { useId, useState, type ReactNode } from 'react';
import { recordUpgradeIntent, startCheckout, type UpgradeIntentResponse } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { nowIso } from '../../lib/format';
import { allowedRedirect, leaveTo } from '../settings/links';
import { ActionError } from '../settings/shared';
import { UnusableAnswer, useAction } from '../settings/useAction';
import { Banner, Button, ButtonLink, Card, Icon, PageHeader } from '../ui';

type Billing = 'yearly' | 'monthly';

const PILOT_TEXT = 'The pilot is free: Pro features are unlocked.';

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
export function PricingScreen() {
  const { mode, user } = useApp();
  return (
    <div className="space-y-6">
      <PageHeader title="Pricing" lead="Juggle is free during the pilot. Tapping Upgrade tells us Pro is worth building." />
      <div className="grid items-start gap-4 md:grid-cols-3">
        <PlanCard
          name="Free"
          price={<Price amount="CA$0" />}
          features={[
            'Crunch Radar, week plan and every rebalance, with undo',
            '3 AI explanations a week, then plain template ones',
            '5 syllabus readings a term',
            'Export and delete any time',
          ]}
        />
        {/* Remounts per account, so a message or choice never carries over. */}
        <ProCard key={`${mode}:${user?.id ?? ''}`} />
        <PlanCard
          name="Career centre"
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
      </div>
      <p className="max-w-prose text-sm text-ink-muted">
        Prices are the plan for after the pilot. Payments run in test mode only: no real card is charged.
      </p>
    </div>
  );
}

function Price({ amount, per }: { amount: string; per?: string }) {
  return (
    <p className="text-ink">
      <span className="nums text-[32px] leading-none font-semibold tracking-[-0.02em]">{amount}</span>
      {per ? <span className="text-sm text-ink-soft"> {per}</span> : null}
    </p>
  );
}

function PlanCard({
  name,
  price,
  features,
  footer,
  badge,
}: {
  name: string;
  price: ReactNode;
  features: string[];
  footer?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <Card title={name} actions={badge} className="flex h-full flex-col">
      {price}
      <ul className="mt-4 space-y-2">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-sm text-ink-soft">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      {footer ? <div className="mt-6">{footer}</div> : null}
    </Card>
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
      price={billing === 'yearly' ? <Price amount="CA$39" per="per year" /> : <Price amount="CA$5.99" per="per month" />}
      badge={
        <span className="rounded-[6px] bg-paper-sunk px-2 py-1 text-xs font-medium text-ink-soft">Test payments only</span>
      }
      features={['Everything in Free', 'AI explanations without the weekly limit', 'Syllabus readings without the term limit']}
      footer={
        <div className="space-y-3">
          <fieldset className="space-y-2" disabled={busy !== null}>
            <legend className="mb-2 text-sm font-medium text-ink">Billing</legend>
            {options.map((o) => (
              <label
                key={o.value}
                className={`pressable flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-4 ${
                  billing === o.value ? 'border-brand-700 bg-brand-50' : 'border-line-strong bg-paper-raised hover:border-ink-muted'
                }`}
              >
                <input
                  type="radio"
                  name={groupId}
                  value={o.value}
                  checked={billing === o.value}
                  onChange={() => setBilling(o.value)}
                  className="h-5 w-5 accent-brand-700"
                />
                <span className="nums text-ink">{o.label}</span>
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
                <Button
                  fullWidth
                  variant={intent ? 'secondary' : 'primary'}
                  onClick={upgrade}
                  loading={busy !== null}
                  loadingText="One moment…"
                >
                  {intent ? 'Upgrade again' : 'Upgrade to Pro'}
                </Button>
              </>
            )
          ) : mode === 'demo' ? (
            <p className="text-sm text-ink-soft">Upgrading is off in the demo, and nothing is recorded. {PILOT_TEXT}</p>
          ) : (
            <>
              <p className="text-sm text-ink-soft">Sign in to upgrade. {PILOT_TEXT}</p>
              <ButtonLink to="/" fullWidth>
                Sign in to upgrade
              </ButtonLink>
            </>
          )}
          <ActionError message={error} onDismiss={() => setError(null)} />
        </div>
      }
    />
  );
}
