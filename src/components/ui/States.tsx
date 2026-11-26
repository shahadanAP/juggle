import type { ReactNode } from 'react';
import { LogoMark } from '../brand/Logo';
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
  icon,
  className = '',
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** A line icon in a soft tile. Without one, the juggling logo shows instead. */
  icon?: IconName;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center rounded-card border border-line bg-paper-raised px-6 py-12 text-center shadow-card ${className}`}>
      {icon ? (
        <span className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-card bg-brand-50 text-brand-700">
          <Icon name={icon} size={26} />
        </span>
      ) : (
        <span className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-brand-50">
          <LogoMark size={40} animated />
        </span>
      )}
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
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
      <div aria-hidden="true" className="flex justify-center py-2">
        <LogoMark size={36} animated />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="animate-shimmer rounded-card border border-line bg-paper-raised p-4">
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
    <div role="alert" className={`rounded-card border border-over-line bg-over-bg/60 px-5 py-6 ${className}`}>
      <div className="flex items-start gap-3">
        <Icon name="alert" className="mt-0.5 shrink-0 text-over" />
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">{title}</h2>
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
