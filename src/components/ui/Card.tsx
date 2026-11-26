import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Optional heading shown at the top of the card. */
  title?: ReactNode;
  /** Heading level for `title` (default 2). */
  headingLevel?: 2 | 3 | 4;
  /** Small text under the title. */
  description?: ReactNode;
  /** Buttons or links shown at the top-right (stacks under the title on phones). */
  actions?: ReactNode;
  /** 'plain' (default) or 'quiet' (sunk surface, no border) for secondary content. */
  tone?: 'plain' | 'quiet';
  as?: 'section' | 'div' | 'article' | 'li';
}

/** A paper card: the basic surface for grouped content. */
export function Card({
  title,
  headingLevel = 2,
  description,
  actions,
  tone = 'plain',
  as: Tag = 'section',
  className = '',
  children,
  ...rest
}: CardProps) {
  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  const surface =
    tone === 'quiet'
      ? 'bg-paper-sunk/70'
      : 'border border-line bg-paper-raised shadow-card';
  return (
    <Tag className={`rounded-card p-5 sm:p-6 ${surface} ${className}`} {...rest}>
      {title || actions ? (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title ? <H className="font-display text-xl leading-snug font-bold tracking-[-0.015em] text-ink">{title}</H> : null}
            {description ? <p className="mt-1 text-sm text-ink-soft">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}
