import { formatDate } from '../../lib/format';
import type { ISODate } from '../../types';

/** The blue banner that opens the Today screen: the date, how many things are due and how much is left. */
export function DueHero({ count, left, today, tz }: { count: number; left: number; today: ISODate; tz: string }) {
  const heading = count === 0 ? 'Nothing due today' : `${count} ${count === 1 ? 'thing' : 'things'} due today`;
  return (
    <header className="on-brand relative overflow-hidden rounded-panel bg-hero px-5 pt-5 pb-7 text-hero-ink sm:px-7">
      {/* Soft circles for depth; decoration only. */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-12 size-48 rounded-full bg-white/10" />
      <span aria-hidden="true" className="pointer-events-none absolute -right-4 -bottom-20 size-40 rounded-full bg-brand-500/35" />
      <p className="meta relative text-hero-ink/85">{formatDate(today, tz)}</p>
      <h1 className="relative mt-3 font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[40px]">{heading}</h1>
      <p className="relative mt-1.5 text-hero-ink/85">{left === 0 ? 'Nothing left on your plan today.' : `${left} left on your plan today.`}</p>
    </header>
  );
}
