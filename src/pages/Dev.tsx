import { useState } from 'react';
import { CreditMeter } from '../components/plan/CreditMeter';
import { Banner, Button, ButtonLink, Card, LoadingState, PageHeader } from '../components/ui';
import { AI_USES, monthlyProfit, PAID_PLANS, planName, PLANS, type Access } from '../logic/credits';
import { devAction, isApiError, type DevAction } from '../lib/api';
import { useApp } from '../lib/appState';
import { applyPlan, useEntitlement } from '../lib/entitlement';

const VIEWS: { as: Access; label: string }[] = [
  { as: 'dev', label: 'Everything (not charged)' },
  { as: 'free', label: 'Free' },
  ...PAID_PLANS.map((p) => ({ as: p as Access, label: `${PLANS[p].name}, CA$${PLANS[p].price}` })),
];
const cad = (n: number) => `CA$${n.toFixed(2)}`;

/** `/dev`: not in any menu. Opens with the team's code; the server decides, this page only asks. */
export function Dev() {
  const { ready, mode } = useApp();
  const { status, dev, plan } = useEntitlement();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(body: DevAction) {
    setBusy(true);
    setError(null);
    try {
      applyPlan(await devAction(body));
      setCode('');
    } catch (err) {
      setError(isApiError(err) ? err.message : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || (mode === 'signedIn' && status === 'loading')) return <LoadingState label="Loading…" rows={2} />;
  if (mode !== 'signedIn') {
    return (
      <div>
        <PageHeader title="Developer section" />
        <Card title="Sign in first">
          <p className="mb-4 text-ink-soft">A developer account is an ordinary account that the team&apos;s code has unlocked.</p>
          <ButtonLink to="/">Sign in</ButtonLink>
        </Card>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Developer section" lead={dev ? 'Every feature, without paying. Look at the app as any plan.' : 'For the team only.'} className="mb-0" />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!dev ? (
        <Card title="Enter the developer code">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) void act({ action: 'unlock', code });
            }}
          >
            <label className="min-w-0 flex-1 text-sm font-semibold text-ink">
              Code
              <input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 h-11 w-full rounded-control border border-line-strong bg-paper-raised px-3" />
            </label>
            <Button type="submit" loading={busy} loadingText="Checking…" disabled={!code.trim()}>
              Unlock
            </Button>
          </form>
        </Card>
      ) : (
        <>
          <Card title="See the app as" description="The server follows this too: as Free the AI refuses you, as a plan your credits are used.">
            <div role="group" aria-label="See the app as" className="flex flex-wrap gap-2">
              {VIEWS.map((v) => (
                <Button key={v.as} size="sm" variant={plan === v.as ? 'primary' : 'secondary'} aria-pressed={plan === v.as} disabled={busy} onClick={() => void act({ action: 'view', as: v.as })}>
                  {v.label}
                </Button>
              ))}
            </div>
            <div className="mt-4">
              <CreditMeter />
              {plan === 'free' ? <p className="text-sm text-ink-soft">You&apos;re seeing Free: no AI, no Jot, no voice.</p> : null}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act({ action: 'reset' })}>
                Give me the credits back
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act({ action: 'leave' })}>
                Stop being a developer account
              </Button>
            </div>
          </Card>
          <Card title="What each plan earns" description="A month, for one subscriber who uses every credit. Estimates at the 2027 Gemini prices.">
            <div className="overflow-x-auto">
              <table className="nums w-full min-w-[34rem] text-left text-sm">
                <thead className="text-ink-muted">
                  <tr>{['Plan', 'Price', 'Credits', 'Stripe', 'AI', 'Hosting', 'Profit', 'Margin'].map((h) => <th key={h} scope="col" className="py-1.5 pr-3 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {PAID_PLANS.map((p) => {
                    const m = monthlyProfit(p);
                    return (
                      <tr key={p} className="border-t border-line">
                        <th scope="row" className="py-2 pr-3 font-bold">{planName(p)}</th>
                        {[cad(m.price), PLANS[p].credits, cad(m.stripe), cad(m.ai), cad(m.overhead), cad(m.profit), `${Math.floor(m.margin * 100)}%`].map((x, i) => <td key={i} className="pr-3">{x}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="What each use costs">
            <ul className="nums grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {Object.values(AI_USES).map((u) => (
                <li key={u.label} className="flex justify-between gap-3 border-b border-line py-1.5">
                  <span>{u.label}</span>
                  <span className="shrink-0 font-semibold">{u.credits} cr, about US${u.usd}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
