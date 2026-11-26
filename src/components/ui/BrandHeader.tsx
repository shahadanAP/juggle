import type { ReactNode } from 'react';
import { SplitText } from '../motion/SplitText';

/**
 * The pen-blue band at the top of a reference page (Settings, Privacy): a kicker, a big h1 whose
 * words rise in, a lead, and optional content underneath (for example the account status).
 */
export function BrandHeader({ kicker, title, lead, children }: { kicker: string; title: string; lead: ReactNode; children?: ReactNode }) {
  return (
    <header className="on-brand planner-rule-blue relative mb-12 overflow-hidden rounded-[28px] bg-brand-700 px-6 py-10 text-white sm:px-10 sm:py-14">
      <span aria-hidden="true" className="absolute -top-14 -right-14 h-28 w-28 rounded-full bg-highlight sm:-top-10 sm:-right-10 sm:h-56 sm:w-56" />
      <span aria-hidden="true" className="absolute right-28 bottom-8 hidden h-10 w-10 rounded-full border-[5px] border-white/30 sm:block" />
      <p className="meta relative text-brand-100">{kicker}</p>
      <h1 className="relative mt-3 max-w-[18ch] font-display text-[38px] leading-[1] font-black tracking-[-0.04em] sm:text-[60px]">
        <SplitText>{title}</SplitText>
      </h1>
      <p className="relative mt-5 max-w-2xl text-lg leading-relaxed text-brand-100">{lead}</p>
      {children ? <div className="relative mt-7">{children}</div> : null}
    </header>
  );
}
