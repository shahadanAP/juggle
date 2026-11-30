import { useState } from 'react';
import { StatsPanel } from '../components/courses/StatsPanel';
import { InsightsCard } from '../components/insights/InsightsCard';
import { PlanGate } from '../components/pipeline/PlanGate';
import { RetroScreen } from '../components/retro/RetroScreen';
import { SundayReviewLink } from '../components/review/SundayReviewLink';
import { useNow } from '../components/today/useNow';
import { PageHeader } from '../components/ui';
import { tzOf } from '../components/week/weekModel';
import type { UserState } from '../types';

function ProgressView({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const now = useNow();
  const tz = tzOf(input);
  const [view, setView] = useState<'overview' | 'stats'>('overview');
  return (
    <div>
      <PageHeader kicker="Progress" title="How you&apos;re getting on" className="mb-5" />
      <div role="group" aria-label="What to look at" className="mx-auto mb-4 flex w-fit rounded-full bg-paper-sunk p-1">
        {(
          [
            ['overview', 'Overview'],
            ['stats', 'Stats'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${view === id ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="calm space-y-4">
        {view === 'overview' ? (
          <>
            <SundayReviewLink />
            <InsightsCard input={input} schedule={schedule} now={now} tz={tz} />
            <RetroScreen state={state} />
          </>
        ) : (
          <StatsPanel input={input} schedule={schedule} now={now} />
        )}
      </div>
    </div>
  );
}

/** `/progress`: how the last two weeks went, where the pace leads, and the term so far (the semester look-back). Each course lives in Courses. */
export function Progress() {
  return (
    <PlanGate title="Progress" icon="chart" noPlanText="Build a plan to see how you're getting on." loadingLabel="Loading your progress…">
      {(state) => <ProgressView state={state} />}
    </PlanGate>
  );
}
