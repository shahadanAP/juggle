import type { PlannerInput } from '../../types';

export interface PackPickerProps {
  input: PlannerInput;
  /** Called with the new input after the student adds a pack. */
  onApply(next: PlannerInput): void;
}

/** Recruiting packs (FR-17): lists `recruitingPacks()` with source links; "Add" uses `applyPack`. */
export function PackPicker(_props: PackPickerProps) {
  return null;
}
