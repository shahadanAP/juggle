import { hoursNumber } from './dayPlan';
import { ProgressRing } from './ProgressRing';
import { PageHeader } from '../ui';

/**
 * Today's header (the shared PageHeader band): the date, what's due and left, and a ring
 * of today's study. Until a block has ended it shows the hours planned; after that, the hours checked
 * in as done. Only check-ins fill it, so time that just went by never does.
 */
export function TodayBanner({
  kicker,
  title,
  progress,
  anyEnded,
}: {
  kicker: string;
  title: string;
  progress: { done: number; total: number; fraction: number };
  /** A study block has ended, so there is something that could be checked in. */
  anyEnded: boolean;
}) {
  const total = hoursNumber(progress.total);
  const unit = total === '1' ? 'hour' : 'hours';
  const ring =
    progress.total > 0 ? (
      <div className="flex flex-col items-center gap-1">
        {anyEnded ? (
          <ProgressRing fraction={progress.fraction} label={`Study checked in as done: ${hoursNumber(progress.done)} of ${total} ${unit}`}>
            <span className="nums block font-display text-base font-extrabold sm:text-lg">{hoursNumber(progress.done)}</span>
            <span className="nums mt-0.5 block text-[11px] font-semibold text-brand-100">/ {total} h</span>
          </ProgressRing>
        ) : (
          <ProgressRing fraction={0} label={`Study planned today: ${total} ${unit}`}>
            <span className="nums block font-display text-base font-extrabold sm:text-lg">{total} h</span>
          </ProgressRing>
        )}
        <span aria-hidden="true" className="text-[11px] font-semibold whitespace-nowrap text-white/80">
          {anyEnded ? 'study done' : 'study planned'}
        </span>
      </div>
    ) : undefined;
  return <PageHeader kicker={kicker} title={title} aside={ring} className="mb-0" />;
}
