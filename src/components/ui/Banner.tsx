import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type BannerTone = 'info' | 'warning' | 'error' | 'success';

const TONES: Record<BannerTone, { icon: IconName; cls: string }> = {
  info: { icon: 'info', cls: 'border-info-line bg-info-bg text-info' },
  warning: { icon: 'alert', cls: 'border-tight-line bg-tight-bg text-tight' },
  error: { icon: 'alert', cls: 'border-over-line bg-over-bg text-over' },
  success: { icon: 'check-circle', cls: 'border-ok-line bg-ok-bg text-ok' },
};

export interface BannerProps {
  tone?: BannerTone;
  title?: ReactNode;
  children?: ReactNode;
  /** A button or link on the right (wraps under the text on phones). */
  action?: ReactNode;
  /** Shows a close button. */
  onDismiss?: () => void;
  className?: string;
}

/**
 * An inline message strip with icon + text. `error` uses role="alert" (announced immediately);
 * the others use role="status" (polite).
 */
export function Banner({ tone = 'info', title, children, action, onDismiss, className = '' }: BannerProps) {
  const t = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-start gap-x-3 gap-y-2 rounded-control border border-l-4 px-4 py-3 ${t.cls} ${className}`}
    >
      <Icon name={t.icon} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5 text-ink-soft' : ''}>{children}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-black/5"
          aria-label="Dismiss"
        >
          <Icon name="x" size={18} />
        </button>
      ) : null}
    </div>
  );
}
