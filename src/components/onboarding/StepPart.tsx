import type { ReactNode } from 'react';

/** One screen of a setup step. The others stay in place, hidden, so nothing typed is lost. */
export function StepPart({ index, part, children }: { index: number; part: number | undefined; children: ReactNode }) {
  return (
    <div data-part={index} hidden={part !== undefined && part !== index} className="space-y-6">
      {children}
    </div>
  );
}
