import { gradeOutlook, type Cutoffs, type Outlook as Numbers } from '../../logic/gradePlan';
import type { Course, GradeEntry } from '../../types';
import { CountUp } from '../motion';
import { Button, Icon } from '../ui';
import { courseStatus, gradeMessage, pct, pctNeeded, type GradeMessage } from './gradeText';

const BANDS = ['A', 'B', 'C'] as const;

/** The course in one column: the target, the number to act on, and where the grade can still land. */
export function Outlook({
  course,
  grades,
  cutoffs,
  tried,
  paused,
  onChangeTarget,
}: {
  course: Course;
  grades: GradeEntry[];
  cutoffs: Cutoffs;
  /** What-if marks; empty outside that mode. */
  tried: Record<string, number>;
  paused: boolean;
  onChangeTarget: () => void;
}) {
  const target = cutoffs[course.targetBand];
  const numbers = gradeOutlook(course, grades, target, tried);
  const message = gradeMessage(course, courseStatus(course, grades, target), grades, cutoffs);
  const whatIf = Object.keys(tried).length > 0;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs text-ink-muted" title={course.name}>
            {course.name}
          </p>
          <p className="nums font-display text-lg leading-tight font-extrabold text-ink">
            Target {course.targetBand} <span className="font-semibold text-ink-muted">{pct(target)}</span>
          </p>
        </div>
        <Button size="sm" variant="secondary" disabled={paused} onClick={onChangeTarget}>
          Change{' '}
          <span className="sr-only">target for {course.code}</span>
        </Button>
      </div>

      <div className={`rounded-card px-4 py-3 ${whatIf ? 'border-2 border-dashed border-brand-600' : 'bg-brand-50'}`}>
        {whatIf ? <WhatIfResult numbers={numbers} band={course.targetBand} target={target} /> : <Headline message={message} />}
      </div>

      <GradeScale numbers={numbers} target={target} band={course.targetBand} />

      <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-soft">
        Still possible:
        {BANDS.filter((b) => numbers.bestPct >= cutoffs[b] - 1e-9).map((b) => (
          <span key={b} className="nums inline-flex items-center gap-1 rounded-full bg-paper-sunk px-2.5 py-0.5 font-bold text-ink">
            {numbers.securedPct >= cutoffs[b] - 1e-9 ? <Icon name="check" size={13} strokeWidth={3} /> : null}
            {b}
            {numbers.securedPct >= cutoffs[b] - 1e-9 ? <span className="sr-only"> (secured)</span> : null}
          </span>
        ))}
        {numbers.bestPct < cutoffs.C - 1e-9 ? <span className="font-semibold text-ink">below C</span> : null}
      </p>
    </div>
  );
}

function Headline({ message }: { message: GradeMessage }) {
  const { title, figure, detail } = message;
  const at = figure ? title.indexOf(figure) : -1;
  return (
    <>
      <p className="font-medium text-ink">
        {figure && at >= 0 ? (
          <>
            {title.slice(0, at)}
            {/* The one number to act on, big in the display face. */}
            <span className="block font-display text-[40px] leading-none font-extrabold tracking-[-0.02em] text-brand-800">
              <CountUp value={Number.parseFloat(figure)} format={(n) => `${Math.round(n * 10) / 10}%`} />
            </span>
            {title.slice(at + figure.length)}
          </>
        ) : (
          title
        )}
      </p>
      {detail ? <p className="mt-1 text-sm text-ink-soft">{detail}</p> : null}
    </>
  );
}

/** The same headline while marks are being tried. */
function WhatIfResult({ numbers, band, target }: { numbers: Numbers; band: string; target: number }) {
  const { neededPct, triedPct } = numbers;
  return (
    <div role="status">
      <p className="meta text-brand-700">What if · not saved</p>
      {neededPct !== null ? (
        <p className="font-medium text-ink">
          <span className="nums block font-display text-[40px] leading-none font-extrabold text-brand-800">{neededPct <= 0 ? '0%' : pctNeeded(neededPct)}</span>
          {neededPct > 100 ? `needed on the rest, so your ${band} target would be out of reach` : `needed on the rest for your ${band} target`}
        </p>
      ) : triedPct !== null ? (
        <p className="font-medium text-ink">
          <span className="nums block font-display text-[40px] leading-none font-extrabold text-brand-800">{pct(triedPct)}</span>
          {triedPct >= target - 1e-9 ? `for the course, which reaches your ${band} target` : `for the course, below your ${band} target`}
        </p>
      ) : null}
    </div>
  );
}

/** 0 to 100 for the whole course: already secured, still open, and the target line. Words repeat it below. */
function GradeScale({ numbers, target, band }: { numbers: Numbers; target: number; band: string }) {
  const { securedPct, bestPct, pacePct, totalWeight } = numbers;
  if (totalWeight <= 0) return null;
  const at = (n: number) => `${Math.min(100, Math.max(0, n))}%`;
  return (
    <div>
      <div aria-hidden="true" className="relative pt-4">
        <span className={`absolute top-0 text-[11px] font-bold text-ink ${target > 85 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: at(target) }}>
          {band}
        </span>
        <div className="relative h-3 overflow-hidden rounded-full bg-line">
          <span className="absolute inset-y-0 left-0 bg-brand-200" style={{ width: at(bestPct) }} />
          <span className="absolute inset-y-0 left-0 bg-brand-700" style={{ width: at(securedPct) }} />
        </div>
        <span className="absolute -bottom-1 h-5 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-paper-raised" style={{ left: at(target) }} />
      </div>
      <dl className="nums mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Secured', value: pct(securedPct), key: 'bg-brand-700' },
          { label: 'At this average', value: pacePct === null ? '–' : `≈ ${pct(pacePct)}`, key: '' },
          { label: 'Best case', value: pct(bestPct), key: 'bg-brand-200' },
        ].map((s) => (
          <div key={s.label} className="rounded-control bg-paper-sunk px-1 py-1.5">
            <dd className="font-display text-base font-extrabold text-ink">{s.value}</dd>
            <dt className="flex items-center justify-center gap-1 text-[11px] leading-tight text-ink-muted">
              {s.key ? <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${s.key}`} /> : null}
              {s.label}
            </dt>
          </div>
        ))}
      </dl>
    </div>
  );
}
