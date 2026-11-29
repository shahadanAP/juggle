import { STATUS_DESCRIPTION, STATUS_WORD } from '../../lib/status';
import type { LoadStatus } from '../../types';

/**
 * Each status gets its own weight, so the eye lands on trouble first:
 * on track is a quiet green chip, tight is highlighter yellow, overloaded is yellow on ink.
 */
const STYLE: Record<LoadStatus, { level: 1 | 2 | 3; chip: string; on: string; off: string }> = {
  green: { level: 1, chip: 'bg-ok-bg text-ok ring-1 ring-inset ring-ok-line', on: 'fill-ok', off: 'fill-ok/25' },
  amber: { level: 2, chip: 'bg-highlight text-ink', on: 'fill-ink', off: 'fill-ink/25' },
  red: { level: 3, chip: 'bg-ink text-caution shadow-[0_4px_12px_-4px_rgb(22_21_31/0.5)]', on: 'fill-caution', off: 'fill-caution/35' },
};

/** Three bars that fill up like a meter: 1 on track, 2 tight, 3 overloaded. Readable without colour. */
function LoadMeter({ level, on, off, size }: { level: 1 | 2 | 3; on: string; off: string; size: 'sm' | 'md' }) {
  const px = size === 'sm' ? 13 : 15;
  return (
    <svg aria-hidden="true" focusable="false" width={px} height={px} viewBox="0 0 14 14" className="shrink-0">
      {[5, 8.5, 12].map((height, i) => (
        <rect key={i} x={i * 5} y={13 - height} width="3.5" height={height} rx="1" className={i < level ? on : off} />
      ))}
    </svg>
  );
}

export interface StatusBadgeProps {
  status: LoadStatus;
  /** 'md' (default) or 'sm' for dense rows. */
  size?: 'sm' | 'md';
  /** Overrides the word (default On track / Tight / Overloaded). Keep it short. */
  label?: string;
  className?: string;
}

/**
 * Week status as a load meter + word + colour (never colour alone): On track / Tight / Overloaded.
 * The visible word is the accessible name; the `title` adds a one-line explanation.
 */
export function StatusBadge({ status, size = 'md', label, className = '' }: StatusBadgeProps) {
  const s = STYLE[status];
  const pad = size === 'sm' ? 'h-7 gap-1.5 pl-2.5 pr-3 text-[13px]' : 'h-8 gap-2 pl-3 pr-3.5 text-sm';
  return (
    <span
      className={`inline-flex items-center rounded-full font-bold whitespace-nowrap ${pad} ${s.chip} ${className}`}
      title={STATUS_DESCRIPTION[status]}
      data-status={status}
    >
      <LoadMeter level={s.level} on={s.on} off={s.off} size={size} />
      <span>{label ?? STATUS_WORD[status]}</span>
    </span>
  );
}
