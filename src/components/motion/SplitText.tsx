import { Children, isValidElement, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { useInView } from './useInView';

/**
 * A headline whose words rise into place one after another, each through its own mask, the
 * first time it scrolls into view. Strings are split into words; any element (a <Highlight>, a
 * link) moves as one word. Screen readers get the text as written.
 */
export function SplitText({
  children,
  as: Tag = 'span',
  className = '',
  delay = 0,
  stagger = 45,
  id,
}: {
  children: ReactNode;
  as?: ElementType;
  className?: string;
  /** ms before the first word moves. */
  delay?: number;
  /** ms between words. */
  stagger?: number;
  id?: string;
}) {
  const [ref, inView] = useInView<HTMLElement>({ rootMargin: '0px 0px -6% 0px' });
  const pieces: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      for (const word of String(child).split(/(\s+)/)) {
        if (!word) continue;
        pieces.push(/^\s+$/.test(word) ? ' ' : word);
      }
    } else if (isValidElement(child)) {
      pieces.push(child);
    }
  });

  let i = 0;
  return (
    <Tag ref={ref} id={id} data-split={inView ? 'shown' : 'pending'} className={`split ${className}`}>
      {pieces.map((p, n) => {
        if (p === ' ') return ' ';
        const style = { '--i': i++, '--split-delay': `${delay}ms`, '--split-stagger': `${stagger}ms` } as CSSProperties;
        return (
          <span key={n} className="split-word">
            <span style={style}>{p}</span>
          </span>
        );
      })}
    </Tag>
  );
}
