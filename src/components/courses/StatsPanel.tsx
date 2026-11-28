import { dayAdherence, projectCapacity, projectSemester, termAdherence, termIsOver } from '../../logic';
import { formatHours, formatPercent } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { EmptyState, Icon, type IconName } from '../ui';
import { shortDay } from '../radar/chartText';

function Stat({ label, hours, icon }: { label: string; hours: number; icon: IconName }) {
  return (
    <div className="rounded-control bg-paper-sunk px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
        <Icon name={icon} size={14} />
        {label}
      </p>
      <p className="nums mt-0.5 font-display text-xl leading-none font-extrabold text-ink">{formatHours(hours)}</p>
    </div>
  );
}

/** A quiet strip of the last tracked days: a bar per day, taller for more planned hours, filled by how
 * much of it counted as done. Nothing invented — days with no plan are simply not shown. */
function DayStrip({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const days = dayAdherence(input, schedule, now).slice(-14);
  if (days.length === 0) return null;
  const maxH = Math.max(1, ...days.map((d) => d.plannedH));
  return (
    <div>
      <p className="text-sm font-semibold text-ink">Your last {days.length} tracked day{days.length === 1 ? '' : 's'}</p>
      <ul aria-label="Planned hours and how much counted as done, by day" className="mt-2 flex items-end gap-1.5">
        {days.map((d) => {
          const h = Math.max(6, Math.round((d.plannedH / maxH) * 56));
          const filled = d.pct === null ? 0 : Math.round(d.pct * 100);
          return (
            <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <div aria-hidden="true" className="relative w-full overflow-hidden rounded-t-[3px] bg-paper-sunk" style={{ height: h }}>
                <div className="absolute bottom-0 w-full bg-brand-600" style={{ height: `${filled}%` }} />
              </div>
              <span className="text-[10px] text-ink-muted">{shortDay(d.date, 'ccc')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Stats: what the whole term adds up to (a projection from the real plan, not a guess), how the term
 * has gone so far, and the last two weeks day by day. Shown from day one, so it reads as "here is what
 * this semester asks of you", not a scoreboard that starts empty and judges.
 */
export function StatsPanel({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const projection = projectSemester(input);
  const capacity = projectCapacity(input);
  const term = termAdherence(input, schedule, now);
  const over = termIsOver(input, now);
  const fit = capacity > 0 ? Math.min(1, projection.totalWorkH / capacity) : 0;

  return (
    <div className="space-y-4">
      <section aria-labelledby="stats-term" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
        <h2 id="stats-term" className="font-display text-lg font-extrabold text-ink">
          {over ? 'How the semester went' : 'What this semester adds up to'}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          From your actual plan: every course, shift and application already in it, spread across the whole term. Not a guess — it changes if your plan does.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Assignments & exams" hours={projection.prep} icon="tight" />
          <Stat label="Weekly course work" hours={projection.upkeep} icon="calendar" />
          <Stat label="Applications" hours={projection.application} icon="briefcase" />
          <Stat label="Catch-up buffer" hours={projection.buffer} icon="refresh" />
          <Stat label="Sleep" hours={projection.personal.sleep} icon="clock" />
          <Stat label="Meals & chores" hours={projection.personal.living} icon="home" />
          <Stat label="Free time kept clear" hours={projection.personal.social} icon="sparkle" />
          <Stat label="Commute" hours={projection.personal.commute} icon="arrow-right" />
        </div>
        <div className="mt-4">
          <p className="flex items-baseline justify-between text-sm">
            <span className="font-semibold text-ink">{formatHours(projection.totalWorkH)} of study, course work and applications</span>
            <span className="nums text-ink-soft">against {formatHours(capacity)} free over the term</span>
          </p>
          <div aria-hidden="true" className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-paper-sunk">
            <div className={`h-full rounded-full ${fit >= 0.95 ? 'bg-over' : 'bg-brand-600'}`} style={{ width: `${Math.max(fit * 100, 3)}%` }} />
          </div>
          {projection.applicationCount > 0 ? (
            <p className="mt-2 text-xs text-ink-muted">Counts {projection.applicationCount} application{projection.applicationCount === 1 ? '' : 's'} currently in your plan — add more any time on Jobs.</p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="stats-pace" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
        <h2 id="stats-pace" className="font-display text-lg font-extrabold text-ink">
          {over ? 'How closely you followed the plan' : 'How closely you’re following the plan'}
        </h2>
        {term.pct === null ? (
          <EmptyState icon="chart" title="Nothing to show yet" description="Once a planned study block's day has passed, how much of it you did shows up here." />
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-soft">
              Added up over every day with a plan so far, not a day-by-day average — one heavy day doesn't hide a light one.
            </p>
            <p className="nums mt-3 font-display text-3xl leading-none font-extrabold text-ink">{formatPercent(term.pct)}</p>
            <p className="mt-1 text-sm text-ink-soft">
              {formatHours(term.countedH)} counted done of {formatHours(term.plannedH)} planned, over {term.daysTracked} day{term.daysTracked === 1 ? '' : 's'}.
            </p>
            <div className="mt-4">
              <DayStrip input={input} schedule={schedule} now={now} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
