export const EST_EXPLANATION = 'estimated from your usual shifts until the real roster is in';

/** The small "est." marker; its accessible name carries the full explanation. */
export function EstBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[6px] border border-dashed border-line-strong bg-paper-raised px-1.5 text-xs font-medium text-ink-muted ${className}`}
      title={`Estimated: ${EST_EXPLANATION}`}
    >
      est.<span className="sr-only"> ({EST_EXPLANATION})</span>
    </span>
  );
}
