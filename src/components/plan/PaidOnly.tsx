import type { ReactNode } from 'react';
import { useEntitlement } from '../../lib/entitlement';
import { Jot } from '../mascot/Jot';
import { Banner, ButtonLink, LoadingState, PageHeader } from '../ui';

/** A screen that comes with a paid plan. */
export function PaidOnly({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { status, ai } = useEntitlement();
  if (ai) return children;
  if (status === 'loading') return <LoadingState label="Checking your plan…" rows={3} />;
  return (
    <div>
      <PageHeader kicker="Paid plans" title={title} />
      <section className="flex flex-col items-center gap-3 rounded-card border border-line bg-paper-raised px-6 py-10 text-center shadow-card">
        <Jot size={96} mood="wave" />
        <h2 className="font-display text-2xl font-extrabold text-ink">{title} comes with a paid plan</h2>
        <p className="max-w-prose text-ink-soft">{text}</p>
        <ButtonLink to="/pricing">See plans</ButtonLink>
      </section>
    </div>
  );
}

/** Above a screen that reads something with AI, on a free account: what still works. */
export function AiPlanNote({ className = '' }: { className?: string }) {
  const { status, ai } = useEntitlement();
  if (status === 'loading' || ai) return null;
  return (
    <Banner tone="info" className={className} title="Reading with AI comes with a paid plan" action={<ButtonLink to="/pricing" size="sm" variant="secondary">See plans</ButtonLink>}>
      On Free you can add everything here by hand, and D2L still brings in your courses and due dates.
    </Banner>
  );
}
