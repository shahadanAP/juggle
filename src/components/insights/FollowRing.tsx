/** The share of checked-in sessions done, as a ring with the number in the middle. */
export function FollowRing({ rate, label }: { rate: number; label: string }) {
  const r = 42;
  const around = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center">
      <div className="relative size-28">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-paper-sunk)" strokeWidth="12" />
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-brand-700)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${rate * around} ${around}`} className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none" />
        </svg>
        <span className="nums absolute inset-0 grid place-items-center font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink">{Math.round(rate * 100)}%</span>
      </div>
      <p className="nums mt-1.5 text-center text-[13px] font-semibold text-ink-soft">{label}</p>
    </div>
  );
}
