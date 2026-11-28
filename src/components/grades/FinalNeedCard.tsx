import type { Course } from '../../types';
import { Icon } from '../ui';
import { finalNeedLine, leftLabel, type BandNeed, type FinalNeed } from './finalNeed';
import { pct, pctNeeded } from './gradeText';

const WORD: Record<BandNeed['kind'], string> = { needed: 'needs', secured: 'Secured', out_of_reach: 'Out of reach' };

/** The headline for a course on Grades: what the target needs on what's left, and A / B / C side by side. */
export function FinalNeedCard({ course, need }: { course: Course; need: FinalNeed }) {
  if (need.kind === 'empty' || need.kind === 'complete') return null;
  const what = leftLabel(need.items);
  const icon = need.kind === 'secured' ? 'check-circle' : need.kind === 'out_of_reach' ? 'info' : 'flag';
  return (
    <section aria-label={`What ${course.code} needs on ${what}`} className="rounded-card bg-brand-50 px-3 py-2.5 sm:px-4">
      <p className="flex items-start gap-2 text-sm font-semibold text-ink sm:text-base">
        <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-brand-700" />
        <span className="nums">{finalNeedLine(course, need)}</span>
      </p>
      {need.kind !== 'no_marks' ? (
        <table className="nums mt-2 w-full text-left text-sm">
          <caption className="sr-only">Average needed on {what} for each letter</caption>
          <thead>
            <tr className="text-xs text-ink-muted">
              <th scope="col" className="font-semibold">Letter</th>
              <th scope="col" className="font-semibold">From</th>
              <th scope="col" className="text-right font-semibold">On {what}</th>
            </tr>
          </thead>
          <tbody>
            {need.bands.map((b) => (
              <tr key={b.band} className={b.band === need.band ? 'font-bold text-ink' : 'text-ink-soft'}>
                <th scope="row" className="py-0.5 font-[inherit]">
                  {b.band}
                  {b.band === need.band ? <span className="ml-1 text-xs font-semibold text-brand-700">your target</span> : null}
                </th>
                <td>{pct(b.cutoff)}</td>
                <td className="text-right">{b.kind === 'needed' ? pctNeeded(b.pct) : WORD[b.kind]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
