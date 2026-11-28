import { useState } from 'react';
import { TrialCourse } from '../components/whatif/TrialCourse';
import { WhatIfScreen } from '../components/whatif/WhatIfScreen';
import { ButtonLink, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { useApp, usePlanKey } from '../lib/appState';
import type { UserState } from '../types';

/** What-if `/what-if` (Task 10). The screen lives in src/components/whatif/. */
export function WhatIf() {
  const { ready, stateLoading, loadError, reloadState, state } = useApp();
  const planKey = usePlanKey();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" />;
  if (loadError) return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div>
        <PageHeader kicker="What if" title="Try a change first" />
        <EmptyState
          icon="compare"
          title="No plan yet"
          description="Set up your semester, or try the demo, to see what a change would do to your weeks."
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

  return <WhatIfTabs key={planKey} state={state} />;
}

/** Two ways to try something first: a change to the week, or a course you haven't enrolled in yet. */
function WhatIfTabs({ state }: { state: UserState }) {
  const [view, setView] = useState<'week' | 'course'>('week');
  const tabs = (
    <div role="group" aria-label="What to try" className="mb-4 flex w-fit rounded-full bg-paper-sunk p-1">
      {(
        [
          ['week', 'Change my week'],
          ['course', 'Try a course'],
        ] as const
      ).map(([id, label]) => (
        <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${view === id ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'}`}>
          {label}
        </button>
      ))}
    </div>
  );
  return view === 'week' ? (
    <WhatIfScreen state={state} tabs={tabs} />
  ) : (
    <div>
      <PageHeader kicker="What if" icon="compare" title="Try a course first" lead="See how a course you haven't enrolled in yet would change your weeks. Nothing is saved." />
      {tabs}
      <TrialCourse input={state.input} />
    </div>
  );
}
