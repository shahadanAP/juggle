import { formatHours } from '../../lib/format';

/** Bars on one scale: what the current pace gets done (only once there are check-ins), and what doing every session gets done. */
export function PaceBars({ atPace, full, needed }: { atPace: number | null; full: number; needed: number }) {
  const max = Math.max(needed, full, 0.1);
  const row = (label: string, value: number, fill: string) => (
    <div>
      <p className="nums flex justify-between text-[13px]">
        <span className="text-ink-soft">{label}</span>
        <span className="font-bold text-ink">{formatHours(value)}</span>
      </p>
      <span aria-hidden="true" className="mt-1 block h-2.5 overflow-hidden rounded-full bg-paper-sunk">
        <span className={`block h-full origin-left animate-rise rounded-full ${fill}`} style={{ width: `${(value / max) * 100}%` }} />
      </span>
    </div>
  );
  return (
    <div className="mt-3 space-y-2.5">
      {atPace !== null ? row('At your recent pace', atPace, 'bg-brand-300') : null}
      {row('If you do every planned session', full, 'bg-brand-700')}
      {needed > full + 0.01 ? row('All the prep it needs', needed, 'bg-highlight shadow-[inset_0_0_0_1.5px_var(--color-load-work-edge)]') : null}
    </div>
  );
}
