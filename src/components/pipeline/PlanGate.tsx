import { Fragment, type ReactNode } from 'react';
import { useApp, usePlanKey } from '../../lib/appState';
import type { UserState } from '../../types';
import { Banner, Button, ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader, type IconName } from '../ui';

/** Loading, load-error and "no plan yet" states for a screen that needs a plan. */
export function PlanGate({
  kicker,
  title,
  icon,
  noPlanText,
  loadingLabel,
  children,
}: {
  kicker?: string;
  title: string;
  /** The page's icon tile, shown beside the title while there is no plan yet. */
  icon?: IconName;
  noPlanText: string;
  loadingLabel: string;
  children: (state: UserState) => ReactNode;
}) {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label={loadingLabel} rows={4} />;
  if (loadError) return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  if (!state) {
    return (
      <div>
        <PageHeader kicker={kicker} title={title} icon={icon} />
        <EmptyState
          title="No plan yet"
          description={noPlanText}
          action={
            <>
              <ButtonLink to="/start">Build my plan</ButtonLink>
              <ButtonLink to="/" variant="secondary">
                Try the demo
              </ButtonLink>
            </>
          }
        />
      </div>
    );
  }
  // A different account (or the demo) starts fresh, so nothing typed for one plan reaches another.
  return <Fragment key={planKey}>{children(state)}</Fragment>;
}

/**
 * Shown while a rebalance is waiting for Accept or Undo (`useApp().canUndo`). Undoing it restores the
 * whole input from before it, so changes made in the meantime would be lost: screens that edit the
 * input pause until it is settled.
 */
export function PlanChangeNotice({ className = '' }: { className?: string }) {
  const { canUndo, acceptRebalance, undoRebalance } = useApp();
  if (!canUndo) return null;
  return (
    <Banner tone="info" className={className} title="A plan change is waiting for you">
      <p>Accept or undo it first. Undoing it later would also undo anything you change here.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={acceptRebalance}>
          Accept it
        </Button>
        <Button size="sm" variant="ghost" onClick={undoRebalance}>
          Undo it
        </Button>
      </div>
    </Banner>
  );
}
