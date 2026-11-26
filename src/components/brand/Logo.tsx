/**
 * The Juggle logo: an open J with two balls in the air as its dot (one pen blue, one highlighter
 * yellow). Drawn on a 64-unit grid; the same shapes are in public/favicon.svg and brand/.
 */

export type LogoTone = 'ink' | 'onBrand' | 'mono';

const COLORS: Record<LogoTone, { j: string; ball: string; highlight: string }> = {
  ink: { j: 'var(--color-ink)', ball: 'var(--color-brand-700)', highlight: 'var(--color-highlight)' },
  onBrand: { j: '#ffffff', ball: '#b4c3f3', highlight: 'var(--color-highlight)' },
  mono: { j: 'currentColor', ball: 'currentColor', highlight: 'currentColor' },
};

/** The mark alone. Decorative unless `title` is given. */
export function LogoMark({
  size = 32,
  tone = 'ink',
  title,
  animated = false,
  className = '',
}: {
  size?: number;
  tone?: LogoTone;
  title?: string;
  /** The two balls take turns in the air (loading, empty states, celebrations). Stops with reduced motion. */
  animated?: boolean;
  className?: string;
}) {
  const c = COLORS[tone];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`${animated ? 'juggling ' : ''}overflow-visible ${className}`}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <path d="M40 22V41a12 12 0 0 1-23.3 4.1" fill="none" stroke={c.j} strokeWidth="9" strokeLinecap="round" />
      <circle className="juggle-ball" cx="27.5" cy="10.5" r="5.6" fill={c.ball} />
      <circle className="juggle-ball juggle-ball-2" cx="40" cy="10.5" r="5.6" fill={c.highlight} />
    </svg>
  );
}

/** Mark + "Juggle" wordmark. The word is real text, so it reads as the product name. */
export function Logo({ size = 28, tone = 'ink', className = '' }: { size?: number; tone?: LogoTone; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <LogoMark size={size} tone={tone} />
      <span
        className={`leading-none font-extrabold tracking-[-0.03em] ${tone === 'onBrand' ? 'text-white' : 'text-ink'}`}
        style={{ fontSize: Math.round(size * 0.74), fontStretch: '115%' }}
      >
        Juggle
      </span>
    </span>
  );
}
