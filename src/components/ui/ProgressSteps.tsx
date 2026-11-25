import { Icon } from './Icon';

export interface ProgressStepsProps {
  /** Step names, e.g. ['Goals', 'Courses', 'Work', 'Life', 'Recruiting']. */
  steps: string[];
  /** Zero-based index of the current step. */
  current: number;
  /** Optional: lets the student jump back to a finished step. */
  onStepClick?: (index: number) => void;
  className?: string;
}

/**
 * Onboarding progress: "Step 2 of 5 · Courses" + a bar + the step list (labels hidden on phones).
 * The current step has aria-current="step".
 */
export function ProgressSteps({ steps, current, onStepClick, className = '' }: ProgressStepsProps) {
  const total = steps.length;
  const safe = Math.min(Math.max(current, 0), total - 1);
  const pct = total > 1 ? (safe / (total - 1)) * 100 : 100;
  return (
    <nav aria-label="Setup progress" className={className}>
      <p className="text-sm text-ink-soft">
        <span className="font-semibold text-ink">
          Step {safe + 1} of {total}
        </span>
        <span aria-hidden="true"> · </span>
        <span>{steps[safe]}</span>
      </p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-sunk"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={safe + 1}
        aria-valuetext={`Step ${safe + 1} of ${total}: ${steps[safe]}`}
      >
        <div className="h-full origin-left rounded-full bg-brand-700 transition-transform duration-300 ease-out" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <ol className="mt-3 hidden gap-2 sm:flex">
        {steps.map((step, i) => {
          const state = i < safe ? 'done' : i === safe ? 'current' : 'todo';
          const content = (
            <>
              <span
                aria-hidden="true"
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                  state === 'done'
                    ? 'bg-brand-700 text-white'
                    : state === 'current'
                      ? 'border-2 border-brand-700 text-brand-800'
                      : 'border border-line-strong text-ink-muted'
                }`}
              >
                {state === 'done' ? <Icon name="check" size={14} /> : i + 1}
              </span>
              <span className={state === 'todo' ? 'text-ink-muted' : 'text-ink'}>{step}</span>
              {state === 'done' ? <span className="sr-only">(done)</span> : null}
            </>
          );
          return (
            <li key={step} className="flex-1" aria-current={state === 'current' ? 'step' : undefined}>
              {onStepClick && state === 'done' ? (
                <button
                  type="button"
                  onClick={() => onStepClick(i)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-control text-left text-sm transition-colors hover:bg-paper-sunk"
                >
                  {content}
                </button>
              ) : (
                <span className="flex min-h-11 items-center gap-2 text-sm">{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
