import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button, Icon } from '../ui';

/**
 * One question on its own screen: how far along, the question, the answers, and a way back. Moving to
 * the next question puts focus on its heading, so keyboard and screen reader users follow along.
 */
export function QuestionCard({
  step,
  done,
  total,
  kicker,
  question,
  detail,
  children,
  onBack,
  onSkip,
  skipLabel = 'Skip',
  extra,
  focusFirst = false,
}: {
  /** Changes when the question does. */
  step: string;
  /** For the progress bar: questions behind you, out of all of them. */
  done: number;
  total: number;
  /** A few words of context above the question. */
  kicker?: ReactNode;
  question: string;
  detail?: ReactNode;
  children: ReactNode;
  onBack?: () => void;
  onSkip?: () => void;
  skipLabel?: string;
  /** Shortcuts, shown beside Back and Skip. */
  extra?: ReactNode;
  /** Also focus the first question, when the flow opens because the student asked for it. */
  focusFirst?: boolean;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(focusFirst ? null : step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);

  return (
    <section aria-labelledby={id} data-step={step} className="mx-auto w-full max-w-xl rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
      {total > 1 ? (
        <div className="flex items-center gap-3">
          <div role="progressbar" aria-label="Questions" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-sunk">
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${(Math.min(done, total) / total) * 100}%` }} />
          </div>
          <p aria-hidden="true" className="nums text-xs font-semibold text-ink-muted">
            {Math.min(done + 1, total)} / {total}
          </p>
        </div>
      ) : null}
      {/* A new question rises in, so it's clear the screen moved on. */}
      <div key={step} className="animate-page mt-4 text-center">
        {kicker ? <p className="meta text-brand-700">{kicker}</p> : null}
        <h2 ref={heading} id={id} tabIndex={-1} className="mt-1 font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] text-ink focus:outline-none">
          {question}
        </h2>
        {detail ? <div className="nums mt-1 text-sm text-ink-soft">{detail}</div> : null}
        <div className="mt-5">{children}</div>
      </div>
      {onBack || onSkip || extra ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          {onBack ? (
            <Button size="sm" variant="ghost" onClick={onBack} icon={<Icon name="arrow-left" size={16} />}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {extra}
            {onSkip ? (
              <Button size="sm" variant="ghost" onClick={onSkip}>
                {skipLabel}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
