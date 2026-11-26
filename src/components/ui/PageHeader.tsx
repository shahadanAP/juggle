import type { ReactNode } from 'react';
import { SplitText } from '../motion/SplitText';
import type { IconName } from './Icon';

/**
 * The top of a page: a big, heavy h1 whose words rise into place, an optional kicker above
 * (where you are) and lead text below, and actions on the right. Use exactly one per page.
 */
export function PageHeader({
  title,
  kicker,
  lead,
  actions,
  className = '',
}: {
  title: ReactNode;
  /** Kept for older call sites; headers no longer show an icon tile. */
  icon?: IconName;
  kicker?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 ${className}`}>
      <div className="min-w-0">
        {kicker ? <p className="meta mb-3 text-brand-700">{kicker}</p> : null}
        <h1 className="font-display text-[34px] leading-[1.02] font-extrabold tracking-[-0.025em] text-ink sm:text-[48px] lg:text-[54px]">
          {typeof title === 'string' ? <SplitText>{title}</SplitText> : title}
        </h1>
        {lead ? <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-ink-soft">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
