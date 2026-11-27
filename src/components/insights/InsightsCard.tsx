import { formatDate, formatHours } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { insights } from './insightsModel';
import { PaceBars } from './PaceBars';

const pct = (rate: number) => `${Math.round(rate * 100)}%`;
/** "1½ of 2": done sessions, partly done counting half. */
const count = (rate: number, n: number) => {
  const done = Math.round(rate * n * 2) / 2;
  const whole = Math.floor(done);
  return `${whole || done % 1 === 0 ? whole : ''}${done % 1 ? '½' : ''} of ${n}`;
};

/** How the last two weeks went, and where the current pace leads. Built from the student's own check-ins. */
export function InsightsCard({ input, schedule, now, tz }: { input: PlannerInput; schedule: ScheduleResult | null; now: string; tz: string }) {
  const { follow, slip, projection, applications } = insights(input, schedule, now, tz);
  if (!follow && !projection && !applications) return null;
  return (
    <section aria-labelledby="insights-title" className="mb-6 rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <h3 id="insights-title" className="meta text-ink-muted">How you&apos;re doing</h3>
      {follow ? (
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className="nums font-display text-[32px] leading-none font-extrabold tracking-[-0.03em] text-ink">{pct(follow.rate)}</span>
          <span className="text-sm text-ink-soft">of checked-in sessions done in the last two weeks ({count(follow.rate, follow.answered)})</span>
        </p>
      ) : (
        <p className="mt-1.5 text-sm text-ink-soft">Check in after your sessions and Juggle shows how your weeks are going.</p>
      )}

      {projection ? (
        <div className="mt-4 rounded-control bg-brand-50 p-3.5">
          <p className="text-sm font-bold text-ink">
            {projection.title} <span className="font-normal text-ink-muted">· {formatDate(projection.due, tz)}</span>
          </p>
          <PaceBars atPace={projection.atPaceHours} full={projection.plannedHours} needed={projection.plannedHours + projection.missingHours} />
          <p className="mt-2.5 text-[13px] text-ink-soft">
            {projection.missingHours > 0
              ? `${formatHours(projection.missingHours)} of prep doesn't fit before it yet. See fixes on your week to make room.`
              : follow && follow.rate < 0.95
                ? `Doing every planned session gets you ${formatHours(projection.plannedHours - projection.atPaceHours)} more prep before it.`
                : "You're on course for all the prep it needs."}
          </p>
        </div>
      ) : null}

      <ul className="mt-3 space-y-2 text-sm">
        {slip ? (
          <li className="flex gap-2.5">
            <Icon name="info" size={18} className="mt-0.5 shrink-0 text-brand-700" />
            <span className="text-ink-soft">
              <span className="font-bold text-ink">{slip.course.code}</span> sessions slip most ({count(slip.rate, slip.answered)} done). A shorter session or another time of day can help.
            </span>
          </li>
        ) : null}
        {applications ? (
          <li className="flex gap-2.5">
            <Icon name="briefcase" size={18} className="mt-0.5 shrink-0 text-brand-700" />
            <span className="text-ink-soft">
              <span className="nums font-bold text-ink">{applications.sentThisWeek} of {applications.perWeek}</span> applications sent this week.
            </span>
          </li>
        ) : null}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {projection?.missingHours ? <ButtonLink to="/week" size="sm" variant="secondary">See your week</ButtonLink> : null}
        {slip ? <ButtonLink to="/study" size="sm" variant="secondary">Try another study style</ButtonLink> : null}
      </div>
    </section>
  );
}
