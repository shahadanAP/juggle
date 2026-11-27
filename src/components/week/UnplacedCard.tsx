import { formatHours } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Card, Icon } from '../ui';
import { calmTimes } from './weekText';

export interface UnplacedCardProps {
  input: PlannerInput;
  schedule: ScheduleResult;
  weekStart: ISODate;
}

/** Work that didn't fit, with the ranked options. Never hidden. */
export function UnplacedCard({ schedule }: UnplacedCardProps) {
  if (schedule.unplaced.length === 0) return null;
  const total = schedule.unplaced.reduce((s, u) => s + u.hours, 0);

  return (
    <Card
      title="Unplaced hours"
      description={`${formatHours(total)} of work didn't fit before its deadline. Juggle won't drop it, so here are ways to make room.`}
      className="border-tight-line"
    >
      <ul className="space-y-2" aria-label="Work that didn't fit">
        {schedule.unplaced.map((u) => (
          <li key={u.taskId} className="flex items-start gap-3 rounded-control border border-tight-line bg-tight-bg/50 px-3 py-2.5">
            <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-tight" />
            <div className="min-w-0">
              <p className="font-medium text-ink">
                {u.title} <span className="nums font-normal whitespace-nowrap text-ink-soft">· {formatHours(u.hours)}</span>
              </p>
              <p className="text-sm text-ink-soft">{calmTimes(u.reason)}</p>
            </div>
          </li>
        ))}
      </ul>

      {schedule.options.length > 0 ? (
        <>
          <h3 className="mt-6 mb-2 font-display text-lg font-semibold text-ink">Options, best first</h3>
          <ol className="space-y-2">
            {schedule.options.map((o, i) => (
              <li key={`${o.kind}-${i}`} className="rounded-control border border-line bg-paper px-3 py-2.5">
                <div className="flex items-start gap-3">
                  <span className="nums inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 font-display text-sm font-bold text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{o.text}</p>
                    <p className="nums text-sm text-ink-soft">Frees {formatHours(o.hoursFreed)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Card>
  );
}

