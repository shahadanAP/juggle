import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * The top of a page: an h1, optional kicker above and lead text below,
 * and actions on the right. Use exactly one per page.
 */
export function PageHeader({
  title,
  kicker,
  lead,
  actions,
  icon,
  className = '',
}: {
  title: ReactNode;
  /** A coloured icon tile beside the title, e.g. 'briefcase' on Pipeline. */
  icon?: IconName;
  kicker?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-6 flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        {kicker ? (
          <p className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-highlight ring-2 ring-brand-700/15" />
            {kicker}
          </p>
        ) : null}
        <div className="flex items-center gap-3">
          {icon ? (
            <span aria-hidden="true" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-brand-700 text-white shadow-card">
              <Icon name={icon} size={22} />
            </span>
          ) : null}
          <h1 className="font-display text-[32px] leading-[1.05] font-bold tracking-[-0.02em] text-ink sm:text-[42px]">{title}</h1>
        </div>
        {lead ? <p className="mt-2 max-w-prose text-ink-soft">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
