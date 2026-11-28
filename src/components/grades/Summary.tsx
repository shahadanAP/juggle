import type { ReactNode } from 'react';
import { gradeOutlook, type Band, type Cutoffs, type Outlook } from '../../logic/gradePlan';
import type { Course, GradeEntry } from '../../types';
import { Button, Icon } from '../ui';
import { pct, pctNeeded } from './gradeText';

const LOWER: Record<Band, Band[]> = { A: ['B', 'C'], B: ['C'], C: [] };

/** Three figures: the average so far, what the rest needs, and where the course can still end. */
export function Summary({
  course,
  grades,
  cutoffs,
  numbers,
  whatIf,
  paused,
  onSwitch,
}: {
  course: Course;
  grades: GradeEntry[];
  cutoffs: Cutoffs;
  numbers: Outlook;
  whatIf: boolean;
  paused: boolean;
  onSwitch: (band: Band) => void;
}) {
  const band = course.targetBand;
  const target = cutoffs[band];
  const { neededPct, triedPct, currentPct, gradedWeight, securedPct, bestPct, totalWeight } = numbers;
  if (totalWeight <= 0) return <p className="py-3 text-center text-ink-soft">No weighted items yet. Add weights to see what your target needs.</p>;

  if (neededPct === null && !whatIf) {
    return (
      <p className="nums rounded-card bg-brand-50 px-4 py-3 text-center font-medium text-ink">
        Your marks total <strong>{pct(securedPct)}</strong>, which {securedPct >= target - 1e-9 ? 'reaches' : 'is below'} your {band}. Your instructor has the final letter grade.
      </p>
    );
  }

  const lower = LOWER[band].map((b) => ({ b, need: gradeOutlook(course, grades, cutoffs[b]).neededPct })).find((x) => x.need !== null && x.need <= 100);
  let middle: ReactNode;
  if (whatIf && neededPct === null) {
    middle = <Stat label="Course would be" value={pct(triedPct ?? 0)} caption={(triedPct ?? 0) >= target - 1e-9 ? `reaches your ${band}` : `below your ${band}`} big />;
  } else if (neededPct !== null && neededPct > 100) {
    middle = (
      <div>
        <p className="flex items-center gap-1.5 font-display text-xl leading-tight font-extrabold text-ink">
          <Icon name="info" size={18} />
          {band} is out of reach
        </p>
        {whatIf ? (
          <p className="text-xs text-ink-muted">with these tries</p>
        ) : lower ? (
          <Button size="sm" variant="secondary" className="mt-1" disabled={paused} onClick={() => onSwitch(lower.b)}>
            Switch to {lower.b} (needs {pctNeeded(Math.max(0, lower.need ?? 0))})
          </Button>
        ) : (
          <p className="mt-1 text-xs text-ink-soft">Your instructor or an advisor can talk through options.</p>
        )}
      </div>
    );
  } else if (neededPct !== null && neededPct <= 0) {
    middle = (
      <div>
        <p className="flex items-center gap-1.5 font-display text-xl leading-tight font-extrabold text-ink">
          <Icon name="check-circle" size={18} />
          {band} {whatIf ? 'covered' : 'secured'}
        </p>
        <p className="nums text-xs text-ink-muted">{whatIf ? 'Nothing more needed with these tries' : `Your marks already reach ${pct(target)}`}</p>
      </div>
    );
  } else {
    const caption = (
      <>
        <span className="max-sm:hidden">average on each open item, </span>for your {band}
      </>
    );
    middle = <Stat label={whatIf ? 'Need on the others' : 'Need on the rest'} value={pctNeeded(neededPct ?? 0)} caption={caption} big />;
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      <Stat label="So far" value={currentPct === null ? '–' : pct(currentPct)} caption={currentPct === null ? 'No marks yet' : `${pct(gradedWeight)} graded`} />
      {middle}
      <Stat
        label="Can end"
        value={
          <>
            <span aria-hidden="true">
              {pct(securedPct).replace('%', '')}–{pct(bestPct)}
            </span>
            <span className="sr-only">
              between {pct(securedPct)} and {pct(bestPct)}
            </span>
          </>
        }
        caption="course grade"
      />
    </div>
  );
}

function Stat({ label, value, caption, big = false }: { label: string; value: ReactNode; caption: ReactNode; big?: boolean }) {
  return (
    <dl className="min-w-0">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className={`nums font-display leading-tight font-extrabold ${big ? 'text-[32px] text-brand-800 sm:text-[40px]' : 'text-xl text-ink sm:text-2xl'}`}>{value}</dd>
      <dd className="text-xs text-ink-muted">{caption}</dd>
    </dl>
  );
}
