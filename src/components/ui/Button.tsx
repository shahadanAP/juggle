import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control font-semibold ' +
  // Press feedback (scale 0.97) and colour changes only, on one ease-out curve.
  'transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] ' +
  'select-none disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-700 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(15_16_19/0.2)] hover:bg-brand-800 active:bg-brand-900',
  secondary: 'border border-line-strong bg-paper-raised text-ink shadow-card hover:border-ink-muted hover:bg-paper active:bg-paper-sunk',
  ghost: 'text-brand-800 hover:bg-brand-50 active:bg-brand-100',
  danger: 'bg-over text-white shadow-card hover:bg-[#8a1c1c] active:bg-[#741717]',
};

const SIZES: Record<ButtonSize, string> = {
  md: 'px-5 text-[15px] tracking-[-0.005em]',
  sm: 'px-3.5 text-sm',
};

/** Tailwind classes for a button look, e.g. on a custom element. */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', fullWidth = false): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}${fullWidth ? ' w-full' : ''}`;
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Shows a spinner, disables the button and sets aria-busy. */
  loading?: boolean;
  /** Text while loading (defaults to the children). */
  loadingText?: ReactNode;
  icon?: ReactNode;
}

/**
 * Button with primary / secondary / ghost / danger variants and a loading state.
 * Always at least 44 px tall. Defaults to `type="button"`.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  loadingText,
  icon,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${buttonClasses(variant, size, fullWidth)} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}

/** A react-router Link styled as a Button (for navigation, not actions). */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  icon,
  children,
  ...rest
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; icon?: ReactNode }) {
  return (
    <Link className={`${buttonClasses(variant, size, fullWidth)} ${className}`} {...rest}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
