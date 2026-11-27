import { useMemo } from 'react';
import { todayIso } from '../../lib/format';
import type { UserState } from '../../types';
import { InsightsCard } from '../insights/InsightsCard';
import { weeksAhead } from '../radar/weeksAhead';
import { ButtonLink, Card } from '../ui';
import { tzOf } from '../week/weekModel';
import { DueToday } from './DueToday';
import { TodayBoundary } from './TodayBoundary';
import { useNow } from './useNow';

/**
 * The top of Home: today (what's on now and next, the day as a ribbon, what's due, the check-in),
 * then how the term is going. The Crunch Radar sits below it on the same page. A problem here never
 * takes the radar down with it.
 */
export function HomeToday({ state }: { state: UserState }) {
  return (
    <TodayBoundary>
      <HomeTodayInner state={state} />
    </TodayBoundary>
  );
}

function HomeTodayInner({ state }: { state: UserState }) {
  const { input, schedule } = state;
  const tz = tzOf(input);
  const now = useNow();
  const today = todayIso(tz);
  // The radar below offers "See fixes" for overloaded weeks, so How you're doing doesn't repeat it.
  const radarOverloaded = useMemo(() => weeksAhead(input).some((w) => w.status === 'red'), [input]);

  if (today > input.semesterEnd) {
    return (
      <Card tone="quiet" className="mb-8" title="The term is over">
        <p className="text-sm text-ink-soft">Nothing is planned now. Your semester look-back is ready when you are.</p>
        <ButtonLink to="/retro" variant="ghost" size="sm" className="mt-1 -ml-3.5">
          Look back on the term
        </ButtonLink>
      </Card>
    );
  }

  return (
    <div className="mb-8 space-y-5">
      <DueToday state={state} />
      {schedule ? (
        <div className="mx-auto max-w-5xl">
          <InsightsCard input={input} schedule={schedule} now={now} tz={tz} offerFixes={!radarOverloaded} />
        </div>
      ) : null}
    </div>
  );
}
