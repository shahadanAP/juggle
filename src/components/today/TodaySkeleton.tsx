/** Today while the plan loads: the banner, ribbon and cards as quiet shapes, so nothing jumps when it arrives. */
export function TodaySkeleton() {
  const bar = 'animate-shimmer rounded-card bg-paper-sunk motion-reduce:animate-none';
  return (
    <div role="status" aria-label="Loading today…" className="mx-auto max-w-5xl space-y-5">
      <div className="h-[104px] rounded-panel bg-brand-700/80" />
      <div className="rounded-panel border border-line bg-paper-raised px-3 py-4 sm:px-5">
        <div className={`h-14 !rounded-control ${bar}`} />
        <div className="mt-2 h-3 w-full rounded-full bg-paper-sunk" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`h-44 ${bar}`} />
        <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-1">
          <div className={`h-[124px] lg:h-[92px] ${bar}`} />
          <div className={`h-[124px] lg:h-[92px] ${bar}`} />
          <div className={`h-[124px] lg:h-[92px] ${bar}`} />
        </div>
      </div>
    </div>
  );
}
