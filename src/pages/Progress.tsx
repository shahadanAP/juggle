import { useState } from 'react';
import { CourseWorkload } from '../components/courses/CourseWorkload';
import { StatsPanel } from '../components/courses/StatsPanel';
import { InsightsCard } from '../components/insights/InsightsCard';
import { PlanGate } from '../components/pipeline/PlanGate';
import { SundayReviewLink } from '../components/review/SundayReviewLink';
import { useNow } from '../components/today/useNow';
import { tzOf } from '../components/week/weekModel';
import type { UserState } from '../types';

function ProgressView({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const now = useNow();
  const tz = tzOf(input);
  const [view, setView] = useState<'overview' | 'courses' | 'stats'>('overview');
  return (
    <div>
      <header className="on-brand planner-rule-blue relative mb-5 overflow-hidden rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6 sm:py-4">
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -right-8 size-24 rounded-full bg-highlight sm:-top-14 sm:-right-6 sm:size-32" />
        <p className="meta relative text-brand-100">Progress</p>
        <h1 className="relative mt-0.5 pr-14 font-display text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-[28px]">How you&apos;re getting on</h1>
      </header>
      <div role="group" aria-label="What to look at" className="mx-auto mb-4 flex w-fit rounded-full bg-paper-sunk p-1">
        {(
          [
            ['overview', 'Overview'],
            ['courses', 'By course'],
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
          </>
        ) : view === 'courses' ? (
          <CourseWorkload input={input} schedule={schedule} now={now} />
        ) : (
          <StatsPanel input={input} schedule={schedule} now={now} />
        )}
      </div>
    </div>
  );
}

/** `/progress`: how the last two weeks went, where the pace leads, and which course needs the most work. */
export function Progress() {
  return (
    <PlanGate title="Progress" icon="chart" noPlanText="Build a plan to see how you're getting on." loadingLabel="Loading your progress…">
      {(state) => <ProgressView state={state} />}
    </PlanGate>
  );
}
