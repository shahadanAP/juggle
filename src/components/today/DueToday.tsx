import { courseColor } from '../../lib/courseColor';
import { formatTime, toLocalDate } from '../../lib/format';
import type { PlannerInput } from '../../types';
import { tzOf } from '../week/weekModel';
import { DOT } from './courseDot';
import { DueHero } from './DueHero';
import { DueSoon } from './DueSoon';
import { timeLeft } from './dueText';
import { dueOn } from './todayModel';
import { useNow } from './useNow';

/** The Today screen: everything due today, soonest first, then what is coming after it. */
export function DueToday({ input }: { input: PlannerInput }) {
  const tz = tzOf(input);
  const now = useNow();
  const today = toLocalDate(now, tz);
  const items = dueOn(input, today);
  return (
    <div className="space-y-5">
      <DueHero count={items.length} today={today} tz={tz} />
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
                <span className="nums shrink-0 rounded-full bg-due-now px-2.5 py-1 text-sm font-bold text-due-now-ink">{timeLeft(d.due, now)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <DueSoon input={input} today={today} tz={tz} from={1} title="Coming up" />
    </div>
  );
}
