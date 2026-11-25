import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

/**
 * Shown when a view has nothing to show yet. Say what will appear here and offer the next step.
 * Example: <EmptyState title="No weeks yet" description="Add a course to see your radar." action={<ButtonLink to="/start">Add a course</ButtonLink>} />
 */
export function EmptyState({
  title,
  description,
  action,
  icon = 'calendar',
  className = '',
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: IconName;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center rounded-2xl border border-dashed border-line-strong px-5 py-10 text-center ${className}`}>
      <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-paper-sunk text-ink-soft">
        <Icon name={icon} size={22} />
      </span>
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {description ? <p className="mt-1 max-w-sm text-sm text-ink-soft">{description}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div> : null}
    </div>
  );
}

/**
 * Skeleton placeholder while something loads. Announces `label` to screen readers.
 * `rows` controls how many bars are drawn (default 3).
 */
export function LoadingState({ label = 'Loading…', rows = 3, className = '' }: { label?: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={`space-y-3 ${className}`}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="animate-shimmer rounded-xl border border-line bg-paper-raised p-4">
          <div className="h-3.5 w-1/3 rounded bg-paper-sunk" />
          <div className="mt-3 h-2.5 rounded bg-paper-sunk" style={{ width: `${88 - ((i * 17) % 40)}%` }} />
        </div>
      ))}
    </div>
  );
}

/**
 * Something failed. Show a plain message and, when possible, a retry.
 * Never leave a screen blank or stuck: use this in every error branch.
 */
export function ErrorState({
  title = "Something didn't load",
  message,
  onRetry,
  retryLabel = 'Try again',
  action,
  className = '',
}: {
  title?: ReactNode;
  message?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={`rounded-2xl border border-over-line bg-over-bg/60 px-5 py-6 ${className}`}>
      <div className="flex items-start gap-3">
        <Icon name="alert" className="mt-0.5 shrink-0 text-over" />
        <div className="min-w-0">
          <h2 className="font-bold text-ink">{title}</h2>
          {message ? <p className="mt-1 text-sm text-ink-soft">{message}</p> : null}
          {onRetry || action ? (
            <div className="mt-4 flex flex-wrap gap-3">
              {onRetry ? (
                <Button variant="secondary" size="sm" onClick={onRetry} icon={<Icon name="refresh" size={16} />}>
                  {retryLabel}
                </Button>
              ) : null}
              {action}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
