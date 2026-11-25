/**
 * Dev-only workaround. In dev builds, the first call to a function that falls back to a preview
 * mock notifies the header's "Preview data" badge synchronously. If that first call happens while
 * onboarding renders (goal templates, live validation), React warns "Cannot update a component
 * while rendering a different component". Calling the playbook functions once, outside render,
 * as soon as the mocks have loaded avoids that. In production this is one cheap call per page load.
 * (A proper fix is for engine.ts to notify mock-usage listeners asynchronously.)
 */
import { applyPlaybooks, defaultProfile, emptyPlannerInput, engineReady, goalTemplates, validateInput } from '../../lib/engine';
import { DEFAULT_TERM } from './model';

let started = false;

export function warmUpPlaybooks(): void {
  if (started) return;
  started = true;
  void engineReady().then(() => {
    try {
      defaultProfile();
    } catch {
      /* createDraft falls back to the documented defaults */
    }
    try {
      goalTemplates();
    } catch {
      /* shown by the goals step */
    }
    try {
      validateInput(applyPlaybooks(emptyPlannerInput(DEFAULT_TERM), DEFAULT_TERM.start));
    } catch {
      /* reported when the student builds the plan */
    }
  });
}
