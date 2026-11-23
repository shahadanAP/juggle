const CONTROL =
  'block w-full min-h-11 rounded-xl border bg-paper-raised px-3 text-base text-ink placeholder:text-ink-muted ' +
  'focus:outline-none focus-visible:border-brand-700 disabled:opacity-60';

/** Classes for an onboarding text control (matches the UI kit's inputs). */
export function controlClass(invalid: boolean): string {
  return `${CONTROL} ${invalid ? 'border-over' : 'border-line-strong'}`;
}
