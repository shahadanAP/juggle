import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl font-semibold transition-colors ' +
  'select-none disabled:cursor-not-allowed disabled:opacity-60';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-700 text-white shadow-[0_1px_0_rgb(0_0_0/0.15)] hover:bg-brand-800 active:bg-brand-900',
  secondary: 'border border-brand-700 bg-paper-raised text-brand-800 hover:bg-brand-50 active:bg-brand-100',
  ghost: 'text-brand-800 hover:bg-brand-50 active:bg-brand-100',
  danger: 'bg-over text-white hover:bg-[#8a1c1c] active:bg-[#741717]',
};

const SIZES: Record<ButtonSize, string> = {
  md: 'px-5 text-base',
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
