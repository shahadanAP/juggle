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
  /** 'plain' (default) or 'quiet' (sunk paper, no border) for secondary content. */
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
      : 'border border-line bg-paper-raised shadow-[0_1px_0_rgb(29_36_34/0.04),0_8px_24px_-18px_rgb(29_36_34/0.25)]';
  return (
    <Tag className={`rounded-2xl p-4 sm:p-5 ${surface} ${className}`} {...rest}>
      {title || actions ? (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title ? <H className="font-display text-lg leading-snug font-semibold text-ink">{title}</H> : null}
            {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}
