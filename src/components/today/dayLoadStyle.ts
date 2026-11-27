import type { LoadKind } from './dayLoadModel';

export const KIND_NAME: Record<LoadKind, string> = { class: 'Class', work: 'Work', study: 'Study', personal: 'Personal' };

export const KIND_BG: Record<LoadKind, string> = {
  class: 'bg-load-class',
  work: 'bg-load-work',
  study: 'bg-load-study',
  personal: 'bg-load-personal',
};
