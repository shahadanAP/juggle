import { hoursNumber } from './dayPlan';
import { ProgressRing } from './ProgressRing';

/**
 * Today's slim indigo band (the BrandHeader look, compact): the date, what's due and left, and a ring
 * of today's study checked in as done. Only check-ins fill it, so time that just went by never does.
 */
export function TodayBanner({ kicker, title, progress }: { kicker: string; title: string; progress: { done: number; total: number; fraction: number } }) {
  return (
    <header className="on-brand planner-rule-blue relative overflow-hidden rounded-panel bg-brand-700 px-5 py-5 text-white sm:px-7 sm:py-6">
      <span aria-hidden="true" className="absolute -right-12 -bottom-12 size-20 rounded-full bg-highlight sm:-right-14 sm:-bottom-14 sm:size-24" />
      <div className="relative flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="meta text-brand-100">{kicker}</p>
          <h1 className="mt-1.5 font-display text-[28px] leading-[1.05] font-black tracking-[-0.03em] text-balance sm:text-[34px]">{title}</h1>
        </div>
        {progress.total > 0 ? (
          <div className="flex items-center gap-3">
            <ProgressRing fraction={progress.fraction} label={`Study and recruiting checked in as done: ${hoursNumber(progress.done)} of ${hoursNumber(progress.total)} hours`}>
              <span className="nums block font-display text-lg font-extrabold">{hoursNumber(progress.done)}</span>
              <span className="nums mt-0.5 block text-[10px] font-semibold text-brand-100">of {hoursNumber(progress.total)} h</span>
            </ProgressRing>
            <span aria-hidden="true" className="hidden max-w-[9ch] text-sm leading-tight font-semibold text-brand-100 sm:block">
              checked in as done
            </span>
          </div>
        ) : null}
      </div>
    </header>
  );
}
