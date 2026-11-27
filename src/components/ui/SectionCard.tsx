import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * One section of a screen as its own card: a header band with a Juggle-yellow icon and a clear title, so
 * each section reads apart from the next.
 */
export function SectionCard({ id, title, icon, aside, children }: { id: string; title: string; icon: IconName; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-panel border border-line bg-paper-raised shadow-card">
      <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-paper-sunk/70 px-4 py-2.5 sm:px-5">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-today text-ink">
          <Icon name={icon} size={18} />
        </span>
        <h2 id={id} className="font-display text-lg font-extrabold tracking-[-0.02em] text-ink">
          {title}
        </h2>
        {aside ? <div className="ml-auto">{aside}</div> : null}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}
