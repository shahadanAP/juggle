/**
 * "Try the demo": Priya's semester, loaded into memory only (never saved).
 * Source: seed/priya.json (William). The glob keeps the build working before that file exists.
 * Missing seed → dev uses the preview fixture; production reports 'unavailable' ("Demo coming soon").
 */
import type { PlannerInput } from '../types';

const seeds = import.meta.glob<PlannerInput>('../../seed/priya.json', { eager: true, import: 'default' });

/** The seed file's PlannerInput, or null if seed/priya.json isn't in the repo yet. */
export function seedDemoInput(): PlannerInput | null {
  const first = Object.values(seeds)[0];
  return first ? structuredClone(first) : null;
}

export type DemoSource = 'seed' | 'preview';

/** Loads the demo input. Resolves null in production when there's no seed yet. */
export async function loadDemoInput(): Promise<{ input: PlannerInput; source: DemoSource } | null> {
  const seed = seedDemoInput();
  if (seed) return { input: seed, source: 'seed' };
  if (import.meta.env.DEV) {
    const { priyaPreviewInput } = await import('./__preview__/fixture');
    return { input: priyaPreviewInput(), source: 'preview' };
  }
  return null;
}
