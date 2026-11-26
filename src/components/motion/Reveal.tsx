import type { CSSProperties, ElementType, ReactNode } from 'react';
import { useInView } from './useInView';

export interface RevealProps {
  children: ReactNode;
  /** Element to render (default div). */
  as?: ElementType;
  className?: string;
  /** Delay in ms, for a short stagger between siblings (keep it under ~300 in total). */
  delay?: number;
  /** 'rise' (default) moves up 16px while fading in; 'fade' only fades; 'pop' scales from 0.96. */
  effect?: 'rise' | 'fade' | 'pop';
  /** Extra props, e.g. aria attributes or an id. */
  [key: string]: unknown;
}

/**
 * Shows its content with a short entrance the first time it scrolls into view, once.
 * Bars inside it with the `fill-on-reveal` class grow from the left at the same moment.
 * Content is never hidden without JavaScript, without IntersectionObserver, or with reduced motion.
 */
export function Reveal({ children, as: Tag = 'div', className = '', delay = 0, effect = 'rise', style, ...rest }: RevealProps) {
  const [ref, inView] = useInView<HTMLElement>();
  return (
    <Tag
      ref={ref}
      data-reveal={inView ? 'shown' : 'pending'}
      data-effect={effect}
      className={`reveal ${className}`}
      style={{ ...(style as CSSProperties | undefined), '--reveal-delay': `${delay}ms` } as CSSProperties}
      {...rest}
    >
      {children}
    </Tag>
  );
}
