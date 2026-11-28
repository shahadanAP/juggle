import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatHours } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { CourseBars } from './CourseBars';
import { DayStrip } from './DayStrip';
import { ExamReadiness } from './ExamReadiness';
import { FollowRing } from './FollowRing';
import { insights, type CourseSlip, type Projection } from './insightsModel';

/** "1½ of 2": done sessions, partly done counting half. */
const count = (rate: number, n: number) => {
  const done = Math.round(rate * n * 2) / 2;
  const whole = Math.floor(done);
  return `${whole || done % 1 === 0 ? whole : ''}${done % 1 ? '½' : ''} of ${n}`;
};

/** A titled box inside the card, so each measure reads on its own. */
function Panel({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`rounded-card border border-line bg-paper-raised p-4 ${wide ? 'lg:col-span-2' : ''}`}>
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

function SlipNote({ slip }: { slip: CourseSlip }) {
  return (
    <p className="mt-3 flex gap-2.5 text-sm">
      <Icon name="info" size={18} className="mt-0.5 shrink-0 text-brand-700" />
      <span className="text-ink-soft">
        <span className="font-bold text-ink">{slip.course.code}</span> sessions slip most ({count(slip.rate, slip.answered)} done). A shorter session or another time of day can help.{' '}
        <Link to="/study" className="font-semibold text-brand-800 underline underline-offset-2">Try another study style</Link>
      </span>
    </p>
  );
}

/** One plain sentence about the next test, in the student's situation. */
function advice(p: Projection, follow: number | null): string {
  if (p.missingHours > 0) {
    if (p.lastDay) {
      return p.plannedHours > 0
        ? `${formatHours(p.missingHours)} of prep didn't fit. With under a day to go, use the time that's planned.`
        : `${formatHours(p.missingHours)} of prep didn't fit, and there's no free study time left before it. Go in with what you've done.`;
    }
    return p.plannedHours === 0
      ? `Nothing is planned for it yet: ${formatHours(p.missingHours)} of prep doesn't fit. See fixes on your week to make room.`
      : `${formatHours(p.missingHours)} of prep doesn't fit before it yet. See fixes on your week to make room.`;
  }
  if (follow !== null && follow < 0.95 && p.atPaceHours !== null) {
    return `Doing every planned session gets you ${formatHours(p.plannedHours - p.atPaceHours)} more prep before it.`;
  }
  return "You're on course for all the prep it needs.";
}

/**
 * How the last two weeks went and where the current pace leads, shown rather than told: a ring, a chart of
 * the last 14 days, a bar per course and the next test's readiness. Built from the student's own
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
  /** False when the weeks-ahead card already offers "See fixes", so there is only one. */
  offerFixes?: boolean;
}) {
  const { days, courses, follow, slip, projection, applications } = insights(input, schedule, now, tz);
  if (!follow && !projection && !applications) {
    return (
      <section aria-labelledby="insights-title" className="rounded-card border border-line bg-paper-raised p-4 shadow-card">
        <h2 id="insights-title" className="sr-only">How you&apos;re doing</h2>
        <p className="text-ink-soft">Nothing to show yet. After a study session, check in on Today and your weeks will start to show here.</p>
        <ButtonLink to="/today" size="sm" variant="secondary" className="mt-3">
          Open Today
        </ButtonLink>
      </section>
    );
  }
  const fixes = offerFixes && projection && projection.missingHours > 0 && !projection.lastDay;
  return (
    // The page header already says what this is: the stat cards sit straight under it.
    <section aria-labelledby="insights-title">
      <h2 id="insights-title" className="sr-only">How you&apos;re doing</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Sessions done" wide={courses.length <= 1}>
          {follow ? (
            <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              <FollowRing rate={follow.rate} label={`${count(follow.rate, follow.answered)} sessions done`} />
              <DayStrip days={days} />
            </div>
          ) : (
            <p className="text-sm text-ink-soft">Check in after your sessions to see how your weeks are going.</p>
          )}
        </Panel>

        {courses.length > 1 ? (
          <Panel title="By course">
            <CourseBars courses={courses} weakest={slip?.course.id} />
            {slip ? <SlipNote slip={slip} /> : null}
          </Panel>
        ) : slip ? (
          <Panel title="Where it slips" wide>
            <SlipNote slip={slip} />
          </Panel>
        ) : null}

        {projection ? (
          <Panel title="Next test" wide={!applications}>
            <ExamReadiness p={projection} tz={tz} />
            <p className="mt-3 text-[13px] text-ink-soft">{advice(projection, follow?.rate ?? null)}</p>
            {fixes ? (
              <ButtonLink to="/week" size="sm" variant="secondary" className="mt-2">
                See fixes on your week
              </ButtonLink>
            ) : null}
          </Panel>
        ) : null}

        {applications ? (
          <Panel title="Applications this week" wide={!projection}>
            <p className="nums font-display text-[28px] leading-none font-extrabold text-ink">
              {applications.sentThisWeek} <span className="text-base font-bold text-ink-muted">of {applications.perWeek} sent</span>
            </p>
            <span aria-hidden="true" className="mt-3 flex gap-1.5">
              {Array.from({ length: Math.max(applications.perWeek, applications.sentThisWeek) }, (_, i) => (
                <span key={i} className={`h-3 flex-1 rounded-full ${i < applications.sentThisWeek ? 'bg-brand-700' : 'bg-paper-sunk'}`} />
              ))}
            </span>
          </Panel>
        ) : null}
      </div>
    </section>
  );
}
