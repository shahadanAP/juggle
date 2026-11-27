import type { LoadKind } from './dayLoadModel';

export const KIND_NAME: Record<LoadKind, string> = { class: 'Class', work: 'Work', study: 'Study', personal: 'Personal' };

export const KIND_BG: Record<LoadKind, string> = {
  class: 'bg-load-class',
  work: 'bg-load-work shadow-[inset_0_0_0_1.5px_var(--color-load-work-edge)]',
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
