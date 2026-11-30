import { formatHours, toLocalDate } from '../../lib/format';
import type { RescuePlan, RescueTask } from '../../logic';
import type { ISODateTime } from '../../types';
import { Button, Icon } from '../ui';
import { at, range, taskName } from './rescueText';

/** The one thing to look at: does it fit, and what to do next. */
export function PlanSummary({ days, plan, tasks, now, tz, waitingClashes, onApply }: { /** How far ahead it looks. */ days: number; plan: RescuePlan; tasks: RescueTask[]; now: ISODateTime; tz: string; waitingClashes: number; onApply: () => void }) {
  const next = plan.sessions[0];
  const nextTask = next ? tasks.find((t) => t.id === next.taskId) : undefined;
  const short = plan.outcomes.filter((o) => o.shortH > 0); // already in deadline order
  const waiting = plan.outcomes.filter((o) => o.task.needH > 0);
  const title = short.length ? `${formatHours(plan.shortH)} of work doesn’t fit` : waiting.length === 0 ? 'Everything is done' : plan.status === 'tight' ? 'It all fits, but only just' : 'It all fits';
  const detail = short.length
    ? `First at risk: ${taskName(short[0].task)}, ${formatHours(short[0].shortH)} short, due ${at(short[0].task.due, tz, 'cccc')}.${short.length > 1 ? ` ${short.length - 1} other${short.length === 2 ? ' is' : 's are'} short too.` : ''}`
    : waiting.length === 0 ? `Nothing is due in the next ${days} days.` : `At least ${formatHours(plan.spareH)} to spare before each deadline in the next ${days} days.`;

  return (
    <section aria-label="Your plan" className="overflow-hidden rounded-panel border border-line bg-paper-raised shadow-card">
      <div className={`border-l-[6px] p-5 sm:p-6 ${short.length ? 'border-today' : 'border-brand-700'}`}>
        <h2 className="font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-3xl">{title}</h2>
        <p className="mt-1 text-base text-ink-soft">{detail}</p>
        {next && nextTask ? (
          <div className="mt-5 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-muted">
                Start with this, {toLocalDate(next.start, tz) === toLocalDate(now, tz) ? 'today' : at(next.start, tz, 'cccc')} {range(next.start, next.end, tz)}
              </p>
              <p className="text-lg leading-snug font-extrabold text-ink">{taskName(nextTask)}</p>
            </div>
            <Button className="shrink-0" disabled={waitingClashes > 0} onClick={onApply} icon={<Icon name="check" size={16} />}>
              {waitingClashes ? `Confirm ${waitingClashes} clash${waitingClashes === 1 ? '' : 'es'} first` : 'Put in my calendar'}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
