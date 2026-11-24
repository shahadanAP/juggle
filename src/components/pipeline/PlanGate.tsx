import type { ReactNode } from 'react';
import { useApp } from '../../lib/appState';
import type { UserState } from '../../types';
import { Banner, Button, ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../ui';

/** Loading, load-error and "no plan yet" states for a screen that needs a plan. */
export function PlanGate({
  kicker,
  title,
  noPlanText,
  loadingLabel,
  children,
}: {
  kicker?: string;
  title: string;
  noPlanText: string;
  loadingLabel: string;
  children: (state: UserState) => ReactNode;
}) {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  if (!ready || stateLoading) return <LoadingState label={loadingLabel} rows={4} />;
  if (loadError) return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;
  if (!state) {
    return (
      <div className="animate-rise">
        <PageHeader kicker={kicker} title={title} />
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
  return <>{children(state)}</>;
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
    <Banner
      tone="info"
      className={className}
      title="A plan change is waiting for you"
      action={
        <>
          <Button size="sm" variant="secondary" onClick={acceptRebalance}>
            Accept it
          </Button>
          <Button size="sm" variant="ghost" onClick={undoRebalance}>
            Undo it
          </Button>
        </>
      }
    >
      Accept or undo it first. Undoing it later would also undo anything you change here.
    </Banner>
  );
}
