import { courseColor } from '../../lib/courseColor';
import { formatDate, formatTime, toLocalDate } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { BrandHeader } from '../ui/BrandHeader';
import { tzOf } from '../week/weekModel';
import { DOT } from './courseDot';
import { timeLeft } from './dueText';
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
      {items.length > 0 ? (
        <ul aria-label="Due today" className="space-y-2.5">
          {items.map((d) => {
            const course = input.courses.find((c) => c.deliverables.some((x) => `d:${x.id}` === d.key));
            const title = course && d.title.startsWith(`${course.code} `) ? d.title.slice(course.code.length + 1) : d.title;
            return (
              <li key={d.key} className="flex items-center gap-3.5 rounded-card border border-line bg-paper-raised p-4 shadow-card">
                <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${course ? DOT[courseColor(course.id, input.courses)] : 'bg-ink-muted'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug font-semibold text-ink">{title}</span>
                  <span className="nums block text-[13px] text-ink-muted">
                    {course ? course.code : 'Application'} · {formatTime(d.due, tz)}
                  </span>
                </span>
                <span className={`nums shrink-0 rounded-full px-2.5 py-1 text-sm font-bold ${Date.parse(d.due) < Date.parse(now) ? 'bg-paper-sunk text-ink-soft' : 'bg-due-now text-due-now-ink'}`}>
                  {timeLeft(d.due, now)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <TodayWork items={work} answers={answersFor(input, today)} now={now} tz={tz} courses={input.courses} />
    </div>
  );
}
