import { formatHours } from '../../lib/format';
import { ButtonLink, Icon } from '../ui';
import type { WeekShape } from './shape';
import { ShapeChart } from './ShapeChart';

function Stat({ label, value, was, tone, scope }: { label: string; value: string; was?: string; tone?: 'tight'; scope?: string }) {
  const changed = was !== undefined && was !== value;
  return (
    <div className={`rounded-control p-3 ${tone === 'tight' ? 'border border-tight-line bg-tight-bg' : 'bg-paper-sunk'}`}>
      <dt className={`flex items-center gap-1 text-xs font-semibold ${tone === 'tight' ? 'text-tight' : 'text-ink-muted'}`}>
        {tone === 'tight' ? <Icon name="alert" size={13} /> : null}
        {label}
      </dt>
      <dd className={`nums mt-0.5 font-display font-extrabold whitespace-nowrap text-ink ${changed ? 'text-lg' : 'text-xl'}`}>
        {changed ? (
          <>
            <span className="text-ink-muted">{was}</span>
            <span aria-hidden="true"> → </span>
            <span className="sr-only"> now, then </span>
            {value}
          </>
        ) : (
          value
        )}
      </dd>
      {was !== undefined && !changed ? <dd className="text-xs text-ink-muted">Same as now</dd> : null}
      {scope ? <dd className="text-xs text-ink-muted">{scope}</dd> : null}
    </div>
  );
}

/**
 * What the chosen method does to the next seven days. While comparing (`now` given), the chart
 * outlines today's plan and every number says what it is now.
 */
export function MethodPreview({ next, now, tz }: { next: WeekShape; now?: WeekShape; tz: string }) {
  const tallest = Math.max(1, ...[...next.days, ...(now?.days ?? [])].map((d) => d.sessions.reduce((s, h) => s + h, 0)));
  const unfit = next.unplacedHours > 0;
  return (
    <>
      <ShapeChart shape={next} tz={tz} max={tallest} before={now} />
      {now ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[3px] bg-line-strong" /> Your plan now
          <span aria-hidden="true" className="ml-2 inline-block h-3 w-3 rounded-[3px] bg-load-study" /> With this method
        </p>
      ) : null}
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Sessions" value={String(next.count)} was={now ? String(now.count) : undefined} />
        <Stat label="Study days" value={`${next.studyDays} of 7`} was={now ? `${now.studyDays} of 7` : undefined} />
        <Stat label="Study time" value={formatHours(next.hours)} was={now ? formatHours(now.hours) : undefined} scope="Next 7 days" />
        <Stat label="Doesn't fit yet" value={formatHours(next.unplacedHours)} was={now ? formatHours(now.unplacedHours) : undefined} tone={unfit ? 'tight' : undefined} scope="Whole term" />
      </dl>
      {unfit ? (
        <p className="mt-2 text-sm text-ink-soft">
          Juggle keeps these hours and shows ways to make room.
          {now ? ' A method only reshapes the work: the total stays the same, so hours that move into this week can leave less room later.' : null}{' '}
          <ButtonLink to="/week" variant="ghost" size="sm" className="-ml-2 inline-flex">
            See fixes
          </ButtonLink>
        </p>
      ) : null}
    </>
  );
}
