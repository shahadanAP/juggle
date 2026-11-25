import type { ReactNode } from 'react';

/**
 * The top of a page: an h1, optional kicker above and lead text below,
 * and actions on the right. Use exactly one per page.
 */
export function PageHeader({
  title,
  kicker,
  lead,
  actions,
  className = '',
}: {
  title: ReactNode;
  kicker?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-6 flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        {kicker ? <p className="mb-2 text-sm font-medium text-ink-muted">{kicker}</p> : null}
        <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] text-balance text-ink sm:text-[34px]">{title}</h1>
        {lead ? <p className="mt-2 max-w-prose text-ink-soft">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
