import { formatDate, formatHours } from '../../lib/format';
import { Icon } from '../ui';
import type { Projection } from './insightsModel';

const SHORT_FILL = 'shadow-[inset_0_0_0_1.5px_var(--color-tight-line)] bg-tight-bg';

/** The next test as one bar: prep done, still planned, and what doesn't fit yet, each labelled with hours. */
export function ExamReadiness({ p, tz }: { p: Projection; tz: string }) {
  const needed = p.doneHours + p.plannedHours + p.missingHours;
  const w = (h: number) => `${needed > 0 ? (h / needed) * 100 : 0}%`;
  const short = p.missingHours > 0;
  const parts = [
    { key: 'done', label: 'Done', hours: p.doneHours, fill: 'bg-brand-700' },
    { key: 'planned', label: 'Planned', hours: p.plannedHours, fill: 'bg-brand-300' },
    { key: 'short', label: 'Not placed', hours: p.missingHours, fill: SHORT_FILL },
  ].filter((x) => x.hours > 0);
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="min-w-0 font-bold text-ink">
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
        className="mt-2 flex h-4 gap-0.5 overflow-hidden rounded-full bg-paper-sunk"
      >
        {parts.map((x) => (
          <span key={x.key} className={`h-full ${x.fill}`} style={{ width: w(x.hours) }} />
        ))}
      </span>
      <ul aria-hidden="true" className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map((x) => (
          <li key={x.key} className="flex items-center gap-1.5 text-[13px] text-ink-soft">
            <span className={`size-3 rounded-[4px] ${x.fill}`} />
            {x.label} <span className="nums font-bold text-ink">{formatHours(x.hours)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
