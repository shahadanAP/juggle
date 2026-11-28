import type { Outlook } from '../../logic/gradePlan';
import { CountUp } from '../motion';
import { pct, type GradeMessage } from './gradeText';

/** The one thing to read: what the rest needs to be, then where the grade can still land. */
export function Standing({ message, numbers, target, band }: { message: GradeMessage; numbers: Outlook; target: number; band: string }) {
  const { title, figure, detail } = message;
  const at = figure ? title.indexOf(figure) : -1;
  return (
    <div className="text-center">
      <p className="font-medium text-ink">
        {figure && at >= 0 ? (
          <>
            {title.slice(0, at)}
            <span className="block font-display text-[48px] leading-none font-extrabold tracking-[-0.03em] text-brand-800">
              <CountUp value={Number.parseFloat(figure)} format={(n) => `${Math.round(n * 10) / 10}%`} />
            </span>
            {title.slice(at + figure.length)}
          </>
        ) : (
          <span className="font-display text-2xl font-extrabold">{title}</span>
        )}
      </p>
      {detail ? <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">{detail}</p> : null}
      {numbers.totalWeight > 0 ? <Scale numbers={numbers} target={target} band={band} /> : null}
    </div>
  );
}

/** 0 to 100 for the whole course: secured, still open, and the target line. The words under it repeat it. */
function Scale({ numbers, target, band }: { numbers: Outlook; target: number; band: string }) {
  const { securedPct, bestPct, pacePct } = numbers;
  const at = (n: number) => `${Math.min(100, Math.max(0, n))}%`;
  return (
    <div className="mt-2">
      <div aria-hidden="true" className="relative py-1">
        <div className="relative h-3 overflow-hidden rounded-full bg-line">
          <span className="absolute inset-y-0 left-0 bg-brand-200" style={{ width: at(bestPct) }} />
          <span className="absolute inset-y-0 left-0 bg-brand-700" style={{ width: at(securedPct) }} />
        </div>
        <span title={`${band} target`} className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-paper-raised" style={{ left: at(target) }} />
      </div>
      <p className="nums mt-1 flex flex-wrap justify-between gap-x-3 text-sm text-ink-soft">
        <span>
          Secured <strong className="text-ink">{pct(securedPct)}</strong>
        </span>
        {pacePct !== null ? (
          <span>
            At this average <strong className="text-ink">≈ {pct(pacePct)}</strong>
          </span>
        ) : null}
        <span>
          Best case <strong className="text-ink">{pct(bestPct)}</strong>
        </span>
      </p>
    </div>
  );
}
