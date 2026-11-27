import type { LoadKind } from './dayLoadModel';

export const KIND_NAME: Record<LoadKind, string> = { class: 'Class', work: 'Work', study: 'Study', personal: 'Personal' };

export const KIND_BG: Record<LoadKind, string> = {
  class: 'bg-load-class',
  work: 'bg-load-work shadow-[inset_0_2px_0_var(--color-load-work-edge)]',
  study: 'bg-load-study',
  personal: 'bg-load-personal',
};

/** Tags are soft tints from the app's course colours and highlighter, with dark text. */
export const KIND_TAG: Record<LoadKind, string> = {
  class: 'bg-course-sky text-course-sky-fg',
  work: 'bg-highlight-soft text-ink',
  study: 'bg-brand-50 text-brand-800',
  personal: 'bg-course-rose text-course-rose-fg',
};

/** The line from a tag to its bars. Yellow is too faint for a thin line, so work uses its darker edge. */
export const KIND_LINE: Record<LoadKind, string> = { ...KIND_BG, work: 'bg-load-work-edge' };
