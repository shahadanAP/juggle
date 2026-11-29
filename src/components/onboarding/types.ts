import type { Issue } from './issues';
import type { Draft } from './model';

/** Props every onboarding step receives. `issues` are already filtered to the ones to show now. */
export interface StepProps {
  draft: Draft;
  update: (fn: (draft: Draft) => Draft) => void;
  issues: Issue[];
  /** For a step split into screens: the one to show. All of it when left out. */
  part?: number;
}
