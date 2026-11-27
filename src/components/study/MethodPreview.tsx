import { formatHours } from '../../lib/format';
import type { WeekShape } from './shape';
import { ShapeChart } from './ShapeChart';

function Stat({ label, value, was }: { label: string; value: string; was?: string }) {
  return (
    <div className="rounded-control bg-paper-sunk p-3">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="nums mt-0.5 font-display text-xl font-extrabold text-ink">{value}</dd>
      {was !== undefined && was !== value ? <dd className="nums text-xs text-ink-muted">Now: {was}</dd> : null}
    </div>
  );
}

/** What the chosen method does to the next seven days, next to the plan as it is. */
export function MethodPreview({ next, now, tz }: { next: WeekShape; now: WeekShape; tz: string }) {
  const tallest = Math.max(1, ...[...next.days, ...now.days].map((d) => d.sessions.reduce((s, h) => s + h, 0)));
  return (
    <>
      <ShapeChart shape={next} tz={tz} max={tallest} />
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Sessions" value={String(next.count)} was={String(now.count)} />
        <Stat label="Study days" value={`${next.studyDays} of 7`} was={`${now.studyDays} of 7`} />
        <Stat label="Study time" value={formatHours(next.hours)} was={formatHours(now.hours)} />
        <Stat label="Doesn't fit yet" value={formatHours(next.unplacedHours)} was={formatHours(now.unplacedHours)} />
      </dl>
    </>
  );
}
