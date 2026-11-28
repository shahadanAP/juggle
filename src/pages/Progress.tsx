import { InsightsCard } from '../components/insights/InsightsCard';
import { PlanGate } from '../components/pipeline/PlanGate';
import { SundayReviewLink } from '../components/review/SundayReviewLink';
import { DueSoon } from '../components/today/DueSoon';
import { useNow } from '../components/today/useNow';
import { tzOf } from '../components/week/weekModel';
import { EmptyState } from '../components/ui';
import { toLocalDate } from '../lib/format';
import type { UserState } from '../types';

function ProgressView({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const now = useNow();
  const tz = tzOf(input);
  return (
    <div>
      <header className="on-brand planner-rule-blue relative mb-5 overflow-hidden rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6 sm:py-4">
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -right-8 size-24 rounded-full bg-highlight sm:-top-14 sm:-right-6 sm:size-32" />
        <p className="meta relative text-brand-100">Progress</p>
        <h1 className="relative mt-0.5 pr-14 font-display text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-[28px]">How you&apos;re getting on</h1>
      </header>
      <div className="calm peer space-y-4">
        <SundayReviewLink />
        <InsightsCard input={input} schedule={schedule} now={now} tz={tz} />
        <DueSoon input={input} schedule={schedule} today={toLocalDate(now, tz)} now={now} tz={tz} />
      </div>
      {/* Each card above hides itself until it has something to say (before the term starts, none do). */}
      <div className="hidden peer-empty:block">
        <EmptyState
          icon="chart"
          title="Nothing to show yet"
          description="Once your term is underway and you check in on your study blocks, how the weeks went and the deadlines coming up show here."
        />
      </div>
    </div>
  );
}

/** `/progress`: how the last two weeks went, where the pace leads, and the deadlines coming. */
export function Progress() {
  return (
    <PlanGate title="Progress" icon="chart" noPlanText="Build a plan to see how you're getting on." loadingLabel="Loading your progress…">
      {(state) => <ProgressView state={state} />}
    </PlanGate>
  );
}
