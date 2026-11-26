import { COURSE_CLASSES, COURSE_COLORS } from '../../lib/courseColor';
import { Icon, type IconName } from '../ui';

/** Each setup step has its own sticky-note colour and icon, used in the track and on the step heading. */
export const STEP_LOOK: { icon: IconName; color: (typeof COURSE_COLORS)[number] }[] = [
  { icon: 'star', color: 'sky' },
  { icon: 'upload', color: 'coral' },
  { icon: 'calendar', color: 'lilac' },
  { icon: 'heart', color: 'teal' },
  { icon: 'briefcase', color: 'rose' },
];

/** Solid segment colours for the track (the course ink colours, so they read on paper). */
const SEGMENT: Record<(typeof COURSE_COLORS)[number], string> = {
  sky: 'bg-course-sky-fg',
  coral: 'bg-course-coral-fg',
  lilac: 'bg-course-lilac-fg',
  teal: 'bg-course-teal-fg',
  rose: 'bg-course-rose-fg',
};

export function stepLook(i: number) {
  const look = STEP_LOOK[i % STEP_LOOK.length];
  return { ...look, classes: COURSE_CLASSES[look.color], segment: SEGMENT[look.color] };
}

/**
 * Onboarding progress as a coloured track: "Step 2 of 5 · Courses", one segment per step (filled once
 * reached), and the step list with icons (labels hidden on phones, where the wizard shows its own jump list).
 * The current step has aria-current="step"; finished steps can be revisited.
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
      <p className="text-sm text-ink-soft">
        <span className="font-semibold text-ink">
          Step {safe + 1} of {total}
        </span>
        <span aria-hidden="true"> · </span>
        <span>{steps[safe]}</span>
      </p>
      <div
        className="mt-2 flex gap-1.5"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={safe + 1}
        aria-valuetext={`Step ${safe + 1} of ${total}: ${steps[safe]}`}
      >
        {steps.map((step, i) => (
          <span key={step} aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-paper-sunk">
            <span
              className={`block h-full origin-left rounded-full transition-transform duration-300 ease-out ${stepLook(i).segment}`}
              style={{ transform: `scaleX(${i <= safe ? 1 : 0})` }}
            />
          </span>
        ))}
      </div>
      <ol className="mt-3 hidden gap-2 sm:flex">
        {steps.map((step, i) => {
          const state = i < safe ? 'done' : i === safe ? 'current' : 'todo';
          const look = stepLook(i);
          const content = (
            <>
              <span
                aria-hidden="true"
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-150 ${
                  state === 'todo' ? 'border border-line-strong bg-paper-raised text-ink-muted' : look.classes.chip
                } ${state === 'current' ? 'ring-2 ring-current ring-offset-2 ring-offset-paper' : ''}`}
              >
                <Icon name={state === 'done' ? 'check' : look.icon} size={16} />
              </span>
              <span className={state === 'todo' ? 'text-ink-muted' : 'font-medium text-ink'}>{step}</span>
              {state === 'done' ? <span className="sr-only">(done)</span> : null}
            </>
          );
          return (
            <li key={step} className="min-w-0 flex-1" aria-current={state === 'current' ? 'step' : undefined}>
              {onStepClick && state === 'done' ? (
                <button
                  type="button"
                  onClick={() => onStepClick(i)}
                  className="pressable flex min-h-11 w-full items-center gap-2 rounded-control pr-2 text-left text-sm hover:bg-paper-sunk"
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
