import { STATUS_DESCRIPTION, STATUS_WORD } from '../../lib/status';
import type { LoadStatus } from '../../types';
import { Icon, type IconName } from './Icon';

const STYLE: Record<LoadStatus, { icon: IconName; cls: string }> = {
  green: { icon: 'check-circle', cls: 'bg-ok-bg text-ok border-ok-line' },
  amber: { icon: 'tight', cls: 'bg-tight-bg text-tight border-tight-line' },
  red: { icon: 'alert', cls: 'bg-over-bg text-over border-over-line' },
};

export interface StatusBadgeProps {
  status: LoadStatus;
  /** 'md' (default) or 'sm' for dense rows. */
  size?: 'sm' | 'md';
  /** Overrides the word (default OK / Tight / Overloaded). Keep it short. */
  label?: string;
  className?: string;
}

/**
 * Week status as icon + word + colour (never colour alone): OK / Tight / Overloaded.
 * The visible word is the accessible name; the `title` adds a one-line explanation.
 */
export function StatusBadge({ status, size = 'md', label, className = '' }: StatusBadgeProps) {
  const s = STYLE[status];
  const pad = size === 'sm' ? 'px-2 py-0.5 text-xs gap-1' : 'px-2.5 py-1 text-sm gap-1.5';
  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold whitespace-nowrap ${pad} ${s.cls} ${className}`}
      title={STATUS_DESCRIPTION[status]}
      data-status={status}
    >
      <Icon name={s.icon} size={size === 'sm' ? 14 : 16} />
      <span>{label ?? STATUS_WORD[status]}</span>
    </span>
  );
}
