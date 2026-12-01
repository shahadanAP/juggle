import { planName } from '../../logic/credits';
import { useEntitlement } from '../../lib/entitlement';
import { formatDate } from '../../lib/format';

/** What's left of this month's credits. Nothing on Free. */
export function CreditMeter() {
  const { plan, credits, left, renewsOn, dev } = useEntitlement();
  if (plan === 'free') return null;
  if (credits === null || left === null) return <p className="text-sm text-ink-soft">Developer account: every feature, and nothing is charged.</p>;
  return (
    <div>
      <p className="nums text-sm font-semibold text-ink">
        {left} of {credits} credits left on {planName(plan)}
        {dev ? ' (developer view)' : ''}
      </p>
      <div role="img" aria-label={`${left} of ${credits} credits left`} className="mt-2 h-2 overflow-hidden rounded-full bg-paper-sunk">
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${(left / credits) * 100}%` }} />
      </div>
      {renewsOn ? <p className="mt-1.5 text-xs text-ink-muted">They start again on {formatDate(renewsOn)}. Unused ones don&apos;t carry over.</p> : null}
    </div>
  );
}
