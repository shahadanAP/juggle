import type { ReactNode } from 'react';
import type { IconName } from './Icon';

/**
 * The top of a page: the slim indigo band every screen shares, with an optional kicker above the h1,
 * lead text below it, and actions under that. Use exactly one per page.
 */
export function PageHeader({
  title,
  kicker,
  lead,
  actions,
  aside,
  className = '',
}: {
  title: ReactNode;
  /** Kept for older call sites; headers no longer show an icon tile. */
  icon?: IconName;
  kicker?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  /** Something small inside the band, at the right (e.g. Today's study ring). */
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-6 ${className}`}>
      <div className="on-brand planner-rule-blue relative overflow-hidden rounded-card bg-brand-700 px-4 py-3 text-white sm:px-6 sm:py-4">
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -right-8 size-24 rounded-full bg-highlight sm:-top-14 sm:-right-6 sm:size-32" />
        <div className={`relative flex items-center justify-between gap-3 ${aside ? '' : 'pr-14 sm:pr-24'}`}>
          <div className="min-w-0">
            {kicker ? <p className="meta text-brand-100">{kicker}</p> : null}
            <h1 className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-[28px]">{title}</h1>
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </div>
      </div>
      {lead ? <p className="mt-3 max-w-[62ch] text-base leading-relaxed text-ink-soft">{lead}</p> : null}
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
