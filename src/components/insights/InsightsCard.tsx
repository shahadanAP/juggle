import { Link } from 'react-router-dom';
import { formatDate, formatHours } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { insights, type Projection } from './insightsModel';
import { PaceBars } from './PaceBars';

const pct = (rate: number) => `${Math.round(rate * 100)}%`;
/** "1½ of 2": done sessions, partly done counting half. */
const count = (rate: number, n: number) => {
  const done = Math.round(rate * n * 2) / 2;
  const whole = Math.floor(done);
  return `${whole || done % 1 === 0 ? whole : ''}${done % 1 ? '½' : ''} of ${n}`;
};

/** One bar for the next test: prep done, prep still planned, and the room it still needs ("3.5 h short"). */
function PrepBar({ p, tz }: { p: Projection; tz: string }) {
  const needed = p.doneHours + p.plannedHours + p.missingHours;
  const w = (h: number) => `${needed > 0 ? (h / needed) * 100 : 0}%`;
  const short = p.missingHours > 0;
  return (
    <div className="mt-4">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-bold text-ink">
          {p.title} <span className="font-normal text-ink-muted">· {formatDate(p.due, tz)}</span>
        </span>
        <span className={`nums inline-flex shrink-0 items-center gap-1 text-[13px] font-bold ${short ? 'text-tight' : 'text-ok'}`}>
          <Icon name={short ? 'tight' : 'check-circle'} size={14} />
          {short ? `${formatHours(p.missingHours)} short` : 'On course'}
        </span>
      </p>
      <span
        role="img"
        aria-label={`${formatHours(p.doneHours)} done, ${formatHours(p.plannedHours)} planned, ${short ? `${formatHours(p.missingHours)} not placed yet` : 'nothing missing'}`}
        className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-paper-sunk"
      >
        <span className="h-full bg-brand-700" style={{ width: w(p.doneHours) }} />
        <span className="h-full bg-brand-300" style={{ width: w(p.plannedHours) }} />
        {short ? <span className="h-full bg-tight-bg shadow-[inset_0_0_0_1.5px_var(--color-tight-line)]" style={{ width: w(p.missingHours) }} /> : null}
      </span>
    </div>
  );
}

/**
 * How the last two weeks went, and where the current pace leads, in one glance: the share of sessions
 * done and one bar for the next test. Everything else is behind "Details". Built from the student's own
 * check-ins; with none yet, nothing is said about pace.
 */
export function InsightsCard({
  input,
  schedule,
  now,
  tz,
  offerFixes = true,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  now: string;
  tz: string;
  /** False when the Crunch Radar below already offers "See fixes", so there is only one. */
  offerFixes?: boolean;
}) {
  const { follow, slip, projection, applications } = insights(input, schedule, now, tz);
  if (!follow && !projection && !applications) return null;
  const fixes = offerFixes && projection && projection.missingHours > 0 && !projection.lastDay;
  const hasDetails = Boolean(projection || slip || applications);
  return (
    <section aria-labelledby="insights-title" className="mb-6 rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <h3 id="insights-title" className="meta text-ink-muted">How you&apos;re doing</h3>
      {follow ? (
        <p className="mt-1.5 flex items-baseline gap-2">
          <span className="nums font-display text-[32px] leading-none font-extrabold tracking-[-0.03em] text-ink">{pct(follow.rate)}</span>
          <span className="min-w-0 truncate text-sm text-ink-soft">of sessions done lately ({count(follow.rate, follow.answered)})</span>
        </p>
      ) : (
        <p className="mt-1.5 text-sm text-ink-soft">Check in after your sessions to see how your weeks are going.</p>
      )}

      {projection ? <PrepBar p={projection} tz={tz} /> : null}

      {hasDetails ? (
        <details className="group mt-2">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
            Details
            <Icon name="chevron-right" size={16} className="transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
          </summary>
          {projection ? (
            <div className="rounded-control bg-brand-50 p-3.5">
              {/* With nothing planned or done, bars of 0 h only repeat the sentence below. */}
              {projection.doneHours + projection.plannedHours > 0 ? (
                <PaceBars atPace={projection.atPaceHours} full={projection.doneHours + projection.plannedHours} needed={projection.doneHours + projection.plannedHours + projection.missingHours} />
              ) : null}
              <p className="mt-2.5 text-[13px] text-ink-soft first:mt-0">
                {projection.missingHours > 0
                  ? projection.lastDay
                    ? projection.plannedHours > 0
                      ? `${formatHours(projection.missingHours)} of prep didn't fit. With under a day to go, use the time that's planned.`
                      : `${formatHours(projection.missingHours)} of prep didn't fit, and there's no free study time left before it. Go in with what you've done.`
                    : projection.plannedHours === 0
                      ? `Nothing is planned for it yet: ${formatHours(projection.missingHours)} of prep doesn't fit. See fixes on your week to make room.`
                    : `${formatHours(projection.missingHours)} of prep doesn't fit before it yet. See fixes on your week to make room.`
                  : follow && follow.rate < 0.95 && projection.atPaceHours !== null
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
                  <span className="font-bold text-ink">{slip.course.code}</span> sessions slip most ({count(slip.rate, slip.answered)} done). A shorter session or another time of day can help.{' '}
                  <Link to="/study" className="font-semibold text-brand-800 underline underline-offset-2">Try another study style</Link>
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
        </details>
      ) : null}
      {fixes ? (
        <ButtonLink to="/week" size="sm" variant="secondary" className="mt-1">
          See fixes on your week
        </ButtonLink>
      ) : null}
    </section>
  );
}
