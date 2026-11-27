import { formatDate, toLocalDate } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { BrandHeader } from '../ui/BrandHeader';
import { tzOf } from '../week/weekModel';
import { DueSpread } from './DueSpread';
import { answersFor, dueOn, itemsOn } from './todayModel';
import { TodayWork } from './TodayWork';
import { useNow } from './useNow';

/** The Today screen: only today. What is due, soonest first, then the work on today's plan. */
export function DueToday({ input, schedule }: { input: PlannerInput; schedule: ScheduleResult | null }) {
  const tz = tzOf(input);
  const now = useNow();
  const today = toLocalDate(now, tz);
  const items = dueOn(input, today);
  // Classes, shifts, study and events. Protected time is yours, so it isn't listed as work.
  const work = itemsOn(input, schedule, today).filter((i) => i.kind !== 'protected');
  const left = work.filter((i) => Date.parse(i.end) > Date.parse(now)).length;
  return (
    <div className="space-y-5">
      <BrandHeader
        kicker={formatDate(today, tz)}
        title={items.length === 0 ? 'Nothing due today' : `${items.length} ${items.length === 1 ? 'thing' : 'things'} due today`}
        lead={left === 0 ? 'Nothing left on your plan today.' : `${left} left on your plan today.`}
      />
      {items.length > 0 ? <DueSpread items={items} input={input} schedule={schedule} now={now} tz={tz} /> : null}
      <TodayWork items={work} answers={answersFor(input, today)} now={now} tz={tz} courses={input.courses} />
    </div>
  );
}
