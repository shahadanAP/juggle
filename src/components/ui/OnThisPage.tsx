import { useEffect, useState } from 'react';

export interface PageSection {
  id: string;
  label: string;
}

/** Which section is being read: the last one whose top has passed the upper third of the screen. */
export function useCurrentSection(ids: string[]) {
  const [current, setCurrent] = useState(ids[0]);
  const key = ids.join('|');
  useEffect(() => {
    const list = key.split('|');
    let frame = 0;
    const check = () => {
      frame = 0;
      let at = list[0];
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.33) at = id;
      }
      // At the very bottom the last section can't scroll up that far; count it as read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) at = list[list.length - 1];
      setCurrent(at);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [key]);
  return current;
}

/**
 * "On this page": a numbered list of the page's sections. It scrolls sideways on phones, stays in
 * view beside the content on wide screens, and marks the section being read.
 */
export function OnThisPage({ sections, className = '' }: { sections: PageSection[]; className?: string }) {
  const current = useCurrentSection(sections.map((s) => s.id));
  return (
    <nav aria-label="On this page" className={`min-w-0 lg:sticky lg:top-24 lg:self-start ${className}`}>
      <p className="meta mb-3 text-ink-muted">On this page</p>
      <ol className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:block lg:space-y-0.5 lg:overflow-visible lg:px-0" data-lenis-prevent>
        {sections.map((s, i) => {
          const active = current === s.id;
          return (
            <li key={s.id} className="shrink-0">
              <a
                href={`#${s.id}`}
                aria-current={active ? 'location' : undefined}
                className={`flex items-center gap-2.5 rounded-control border px-3 py-2 text-sm whitespace-nowrap transition-colors duration-150 lg:border-transparent lg:whitespace-normal ${
                  active ? 'border-brand-700 bg-brand-700 font-semibold text-white' : 'border-line text-ink-soft hover:bg-paper-sunk hover:text-ink'
                }`}
              >
                <span className={`meta ${active ? 'text-highlight' : 'text-ink-muted'}`}>{String(i + 1).padStart(2, '0')}</span>
                {s.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
