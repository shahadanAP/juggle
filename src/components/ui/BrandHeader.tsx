import type { ReactNode } from 'react';
import { SplitText } from '../motion/SplitText';

/**
 * The pen-blue band at the top of a reference page (Settings, Privacy): a kicker, a big h1 whose
 * words rise in, a lead, and optional content underneath (for example the account status).
 */
export function BrandHeader({ kicker, title, lead, children, compact = false }: { kicker: string; title: string; lead: ReactNode; children?: ReactNode; /** A slim band: smaller title, one-line lead. */ compact?: boolean }) {
  return (
    <header className={`on-brand planner-rule-blue relative overflow-hidden rounded-[28px] bg-brand-700 text-white ${compact ? 'mb-6 px-5 py-5 sm:px-8 sm:py-6' : 'mb-12 px-6 py-10 sm:px-10 sm:py-14'}`}>
      <span
        aria-hidden="true"
        className={`absolute rounded-full bg-highlight ${compact ? '-top-10 -right-10 size-24 sm:size-28' : '-top-14 -right-14 h-28 w-28 sm:-top-10 sm:-right-10 sm:h-56 sm:w-56'}`}
      />
      <p className="meta relative text-brand-100">{kicker}</p>
      <h1 className={`relative max-w-[18ch] font-display leading-[1] font-black tracking-[-0.04em] ${compact ? 'mt-2 text-[28px] sm:text-[36px]' : 'mt-3 text-[38px] sm:text-[60px]'}`}>
        <SplitText>{title}</SplitText>
      </h1>
      <p className={`relative max-w-2xl text-brand-100 ${compact ? 'mt-2 text-[15px] leading-snug' : 'mt-5 text-lg leading-relaxed'}`}>{lead}</p>
      {children ? <div className="relative mt-7">{children}</div> : null}
    </header>
  );
}
