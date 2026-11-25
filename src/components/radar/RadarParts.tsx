import { Banner, ButtonLink, Icon, StatusBadge } from '../ui';
import { formatWeekLabel } from '../../lib/format';
import { EstBadge } from './WeekRow';
import { plural, splitLinks, type RadarSummaryData } from './radarUtils';

/** The calm one-glance answer at the top: how many weeks ahead look overloaded, and what to do. */
export function RadarSummary({ summary, semesterOver }: { summary: RadarSummaryData; semesterOver: boolean }) {
  const { ahead, red, amber, estimated } = summary;
  let title: string;
  let detail: string;
  if (semesterOver) {
    title = 'This term is behind you';
    detail = 'Every week below has passed. Start a new plan when next term begins.';
  } else if (red.length > 0) {
    const first = red[0];
    title = `${plural(red.length, 'week')} ${red.length === 1 ? 'looks' : 'look'} overloaded in the next ${plural(ahead.length, 'week')}`;
    detail = `The first is ${formatWeekLabel(first.weekNumber, first.weekStart)}. Open "See fixes" to start some prep earlier.`;
  } else if (amber.length > 0) {
    title = 'Nothing overloaded ahead';
    detail = `${plural(amber.length, 'week')} ${amber.length === 1 ? 'looks' : 'look'} tight, starting with ${formatWeekLabel(amber[0].weekNumber, amber[0].weekStart)}.`;
  } else {
    title = 'Nothing overloaded ahead';
    detail = `All ${plural(ahead.length, 'remaining week')} fit in your free time.`;
  }

  const alarm = red.length > 0 && !semesterOver;
  return (
    <section aria-labelledby="radar-summary-title" className="rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <Icon name={alarm ? 'alert' : 'check-circle'} size={20} className={`mt-1 shrink-0 ${alarm ? 'text-over' : 'text-ok'}`} />
        <div className="min-w-0">
          <h2 id="radar-summary-title" className="text-xl leading-snug font-semibold text-balance text-ink">
            {title}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{detail}</p>
          {estimated > 0 && !semesterOver ? (
            <p className="mt-1 text-sm text-ink-muted">
              {plural(estimated, 'week')} {estimated === 1 ? 'uses' : 'use'} your usual shifts until the real roster is in.
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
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
          <Icon name="bolt" size={16} className="shrink-0 text-ink-soft" />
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
