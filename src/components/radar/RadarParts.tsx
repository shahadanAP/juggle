import type { ReactNode } from 'react';
import { Banner, ButtonLink, Icon, StatusBadge } from '../ui';
import { formatWeekLabel } from '../../lib/format';
import type { WeekLoad } from '../../types';
import { CountUp, useInView } from '../motion';
import { BAR_MAX } from './LoadBar';
import { EstBadge } from './WeekRow';
import { plural, splitLinks, type RadarSummaryData } from './radarUtils';

/** Status → the strip colour in the summary (decorative; every week is listed with icon + word below). */
const STRIP: Record<WeekLoad['status'], string> = {
  green: 'bg-ok/70',
  amber: 'bg-tight-line',
  red: 'bg-over',
};

/**
 * The one-glance answer at the top, said with confidence: a big number (how many weeks ahead look
 * overloaded), a strip of the weeks ahead that grows in like a forecast, and what to do next.
 */
export function RadarSummary({ summary, semesterOver }: { summary: RadarSummaryData; semesterOver: boolean }) {
  const { ahead, red, amber, estimated } = summary;
  const alarm = red.length > 0 && !semesterOver;
  let title: ReactNode;
  let detail: string;
  if (semesterOver) {
    title = 'This term is behind you';
    detail = 'Every week below has passed. Start a new plan when next term begins.';
  } else if (alarm) {
    const first = red[0];
    title = (
      <>
        <span className="mr-2 inline-block align-[-0.06em] font-display text-[64px] leading-[0.8] font-bold tracking-[-0.04em] text-over sm:text-[76px]">
          <CountUp value={red.length} />
        </span>{' '}
        <span>{red.length === 1 ? 'week looks' : 'weeks look'} overloaded</span>{' '}
        <span className="mt-1 block text-lg font-medium tracking-normal text-ink-soft sm:text-xl">
          in the next {plural(ahead.length, 'week')}
        </span>
      </>
    );
    detail = `The first is ${formatWeekLabel(first.weekNumber, first.weekStart)}. Open "See fixes" to start some prep earlier.`;
  } else if (amber.length > 0) {
    title = 'Nothing overloaded ahead';
    detail = `${plural(amber.length, 'week')} ${amber.length === 1 ? 'looks' : 'look'} tight, starting with ${formatWeekLabel(amber[0].weekNumber, amber[0].weekStart)}.`;
  } else {
    title = 'Nothing overloaded ahead';
    detail = `All ${plural(ahead.length, 'remaining week')} fit in your free time.`;
  }

  return (
    <section aria-labelledby="radar-summary-title" className="overflow-hidden rounded-panel border border-line bg-paper-raised shadow-card">
      <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-8 sm:p-6">
        <div className="flex min-w-0 items-start gap-4">
          {alarm ? null : (
            <span
              aria-hidden="true"
              className={`inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-card ${semesterOver ? 'bg-brand-50 text-brand-700' : 'bg-ok-bg text-ok'}`}
            >
              <Icon name={semesterOver ? 'star' : 'check-circle'} size={30} />
            </span>
          )}
          <div className="min-w-0">
            <h2
              id="radar-summary-title"
              className="font-display text-2xl leading-tight font-bold tracking-[-0.02em] text-balance text-ink sm:text-[28px]"
            >
              {title}
            </h2>
            <p className="mt-2 text-ink-soft">{detail}</p>
            {estimated > 0 && !semesterOver ? (
              <p className="mt-1 text-sm text-ink-muted">
                {plural(estimated, 'week')} {estimated === 1 ? 'uses' : 'use'} your usual shifts until the real roster is in.
              </p>
            ) : null}
          </div>
        </div>
        {semesterOver ? null : <ForecastStrip weeks={ahead} />}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-paper-sunk/50 px-5 py-3 sm:px-6">
        <ButtonLink to="/week" size="sm" icon={<Icon name="calendar" size={16} />}>
          This week
        </ButtonLink>
        <ButtonLink to="/week" variant="secondary" size="sm" icon={<Icon name="plus" size={16} />}>
          Something came up
        </ButtonLink>
        {semesterOver ? null : (
          <ButtonLink to="/what-if" variant="ghost" size="sm" icon={<Icon name="compare" size={16} />}>
            What if
          </ButtonLink>
        )}
      </div>
    </section>
  );
}

/** The weeks ahead as a little skyline of columns, growing up from the baseline one after another. */
function ForecastStrip({ weeks }: { weeks: WeekLoad[] }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const shown = weeks.slice(0, 14);
  if (shown.length < 2) return null;
  const lineTop = (1 - 1 / BAR_MAX) * 100;
  return (
    <div ref={ref} aria-hidden="true" className="min-w-0">
      <div className="relative flex h-20 items-end gap-1.5 sm:w-56">
        <span className="absolute inset-x-0 border-t border-dashed border-ink/40" style={{ top: `${lineTop}%` }} />
        {shown.map((w, i) => {
          const h = Math.max(0.08, Math.min(w.load, BAR_MAX) / BAR_MAX);
          return (
            <span
              key={w.weekStart}
              className={`min-w-2 max-w-6 flex-1 rounded-t-[4px] ${STRIP[w.status]} ${i === 0 ? 'outline-2 outline-offset-2 outline-brand-700' : ''}`}
              style={{
                height: `${h * 100}%`,
                transformOrigin: 'bottom',
                transform: inView ? 'none' : 'scaleY(0)',
                transition: `transform 700ms var(--ease-out) ${120 + i * 45}ms`,
              }}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between gap-4 text-xs text-ink-muted">
        <span className="font-semibold text-brand-800">Now</span>
        <span className="nums">Week {shown[shown.length - 1].weekNumber}</span>
      </div>
    </div>
  );
}

/** A compact key for the row symbols, set as a quiet caption under the list heading. */
export function RadarLegend() {
  return (
    <section aria-label="Legend">
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-soft">
        <li className="flex items-center gap-1.5">
          <StatusBadge status="green" size="sm" />
          <span>fits with room</span>
        </li>
        <li className="flex items-center gap-1.5">
          <StatusBadge status="amber" size="sm" />
          <span>just fits</span>
        </li>
        <li className="flex items-center gap-1.5">
          <StatusBadge status="red" size="sm" />
          <span>more work than free time</span>
        </li>
        <li className="flex items-center gap-1.5">
          <EstBadge />
          <span>usual shifts, roster not in yet</span>
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-highlight-soft text-ink">
            <Icon name="bolt" size={12} />
          </span>
          <span>2+ things due the same day</span>
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-4 w-0.5 rounded-full bg-ink" />
          <span>line: all your free time</span>
        </li>
      </ul>
    </section>
  );
}

/** International-student work-cap warning from `workCapMessages()`, with the IRCC page as a real link. */
export function WorkCapBanner({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  const parts = messages.map(splitLinks);
  const urls = [...new Set(parts.flatMap((p) => p.urls))];
  return (
    <Banner tone="warning" title="Off-campus work over 24 h">
      <ul className="space-y-1">
        {parts.map((p, i) => (
          <li key={i}>{p.text}</li>
        ))}
      </ul>
      {urls.map((url) => (
        <p key={url} className="mt-1.5">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium break-all text-brand-800 underline underline-offset-2"
          >
            {url.includes('canada.ca') ? 'IRCC: working off campus as a student' : url}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      ))}
    </Banner>
  );
}
