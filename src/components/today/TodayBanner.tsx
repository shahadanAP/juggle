import { hoursNumber } from './dayPlan';
import { ProgressRing } from './ProgressRing';

/**
 * Today's slim indigo band (the BrandHeader look, compact): the date, what's due and left, and a ring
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
  return (
    <header className="on-brand planner-rule-blue relative overflow-hidden rounded-panel bg-brand-700 px-5 py-5 text-white sm:px-7 sm:py-6">
      <span aria-hidden="true" className="absolute -right-12 -bottom-12 size-20 rounded-full bg-highlight sm:-right-14 sm:-bottom-14 sm:size-24" />
      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="meta text-brand-100">{kicker}</p>
          <h1 className="mt-1.5 font-display text-[26px] leading-[1.05] font-black tracking-[-0.03em] text-balance sm:text-[34px]">{title}</h1>
        </div>
        {progress.total > 0 ? (
          <div className="flex shrink-0 flex-col items-center gap-1">
            {anyEnded ? (
              <ProgressRing fraction={progress.fraction} label={`Study checked in as done: ${hoursNumber(progress.done)} of ${total} ${unit}`}>
                <span className="nums block font-display text-base font-extrabold sm:text-lg">{hoursNumber(progress.done)}</span>
                <span className="nums mt-0.5 block text-[10px] font-semibold text-brand-100">/ {total} h</span>
              </ProgressRing>
            ) : (
              <ProgressRing fraction={0} label={`Study planned today: ${total} ${unit}`}>
                <span className="nums block font-display text-base font-extrabold sm:text-lg">{total} h</span>
              </ProgressRing>
            )}
            <span aria-hidden="true" className="text-[10px] font-semibold whitespace-nowrap text-white/80">
              {anyEnded ? 'study done' : 'study planned'}
            </span>
          </div>
        ) : null}
      </div>
    </header>
  );
}
