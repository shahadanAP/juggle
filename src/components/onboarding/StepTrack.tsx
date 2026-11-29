import { Icon } from '../ui';

/**
 * Setup progress, inside the indigo banner: one yellow segment per step reached, "Step 2 of 5", and
 * the step names (on wider screens). Finished steps can be reopened; the current one has
 * aria-current="step".
 */
export function StepTrack({
  steps,
  current,
  onStepClick,
  className = '',
}: {
  steps: string[];
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}) {
  const total = steps.length;
  const safe = Math.min(Math.max(current, 0), total - 1);
  return (
    <nav aria-label="Setup progress" className={className}>
      <div className="flex items-center gap-3">
        <div
          className="flex flex-1 gap-1.5"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={safe + 1}
          aria-valuetext={`Step ${safe + 1} of ${total}: ${steps[safe]}`}
        >
          {steps.map((step, i) => (
            <span key={step} aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
              <span className="block h-full origin-left rounded-full bg-highlight transition-transform duration-300 ease-out" style={{ transform: `scaleX(${i <= safe ? 1 : 0})` }} />
            </span>
          ))}
        </div>
        <p className="nums shrink-0 text-sm font-semibold text-white">
          <span>
            Step {safe + 1} of {total}
          </span>
          <span className="sr-only"> · {steps[safe]}</span>
        </p>
      </div>
      <ol className="mt-3 hidden gap-1.5 sm:flex">
        {steps.map((step, i) => {
          const state = i < safe ? 'done' : i === safe ? 'current' : 'todo';
          const content = (
            <>
              {state === 'done' ? <Icon name="check" size={14} className="shrink-0 text-highlight" /> : null}
              <span>{step}</span>
              {state === 'done' ? <span className="sr-only">(done)</span> : null}
            </>
          );
          const tone = state === 'current' ? 'font-bold text-white' : state === 'done' ? 'text-brand-100' : 'text-white/55';
          return (
            <li key={step} className="min-w-0 flex-1" aria-current={state === 'current' ? 'step' : undefined}>
              {onStepClick && state === 'done' ? (
                <button
                  type="button"
                  onClick={() => onStepClick(i)}
                  className={`flex min-h-9 items-center gap-1 rounded-control px-1 -mx-1 text-sm transition-colors hover:text-white ${tone}`}
                >
                  {content}
                </button>
              ) : (
                <span className={`flex min-h-9 items-center gap-1 text-sm ${tone}`}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
