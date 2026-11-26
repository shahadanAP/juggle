const CONTROL =
  'block w-full min-h-11 rounded-control border bg-paper-raised px-3.5 text-base text-ink placeholder:text-ink-muted ' +
  'transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700 disabled:opacity-60';

/** Classes for an onboarding text control (matches the UI kit's inputs). */
export function controlClass(invalid: boolean): string {
  return `${CONTROL} ${invalid ? 'border-over' : 'border-line-strong'}`;
}

/** A two-way switch (Upload PDF / Paste text): a sunk track with the chosen option raised. */
export const SEGMENTED = 'flex gap-1 rounded-control bg-paper-sunk p-1';

/** One option inside SEGMENTED. Inner radius = 10 - 4 padding = 6. */
export function segmentClass(selected: boolean): string {
  return `pressable min-h-11 flex-1 rounded-md px-3 text-sm font-medium disabled:cursor-not-allowed ${
    selected ? 'bg-paper-raised text-ink shadow-card' : 'text-ink-soft hover:text-ink'
  }`;
}

/** A native file input that matches the text controls. Inner radius = 10 - 8 padding, never below 4. */
export const FILE_INPUT =
  'mt-1.5 block w-full rounded-control border border-dashed border-line-strong bg-paper-raised p-2 text-sm text-ink-soft ' +
  'file:mr-3 file:min-h-11 file:rounded file:border-0 file:bg-brand-50 file:px-4 file:font-medium file:text-brand-800 ' +
  'file:transition-colors hover:file:bg-brand-100';

