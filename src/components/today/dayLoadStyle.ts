import { CATEGORIES, CATEGORY } from '../week/category';
import type { LoadKind } from './dayLoadModel';

const pick = (key: 'label' | 'solid' | 'soft' | 'line') =>
  Object.fromEntries(CATEGORIES.map((c) => [c, CATEGORY[c][key]])) as Record<LoadKind, string>;

export const KIND_NAME = pick('label');
export const KIND_BG = pick('solid');
export const KIND_TAG = pick('soft');
/** The line from a tag to its bars (yellow uses its darker edge, so it can be seen). */
export const KIND_LINE = pick('line');
