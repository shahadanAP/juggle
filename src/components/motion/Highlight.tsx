import type { CSSProperties, ReactNode } from 'react';
import { useInView } from './useInView';

/**
 * The signature: a highlighter swipe behind the one phrase that matters on a screen, drawn on
 * left to right as it scrolls into view. Use it once per screen.
 */
export function Highlight({ children, delay = 250, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLElement>({ rootMargin: '0px 0px -12% 0px' });
  return (
    <mark
      ref={ref}
      data-inked={inView ? 'true' : 'false'}
      className={`highlight bg-transparent text-inherit ${className}`}
      style={{ '--ink-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </mark>
  );
}
