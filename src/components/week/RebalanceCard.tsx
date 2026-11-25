import { useEffect, useRef, useState } from 'react';
import { explainStream } from '../../lib/api';
import type { ChangeEvent, ExplainResponse, Goal, PlannerInput, RebalanceResult } from '../../types';
import { Banner, Button, Icon } from '../ui';
import { DiffList } from './DiffList';
import { diffLines, unchangedLine } from './weekText';

export interface RebalanceCardProps {
  input: PlannerInput;
  goals: Goal[];
  result: RebalanceResult;
  /** The change, when known (it isn't after a page reload). Needed to write the explanation. */
  change: ChangeEvent | null;
  /** One line describing the change. */
  summary: string | null;
  explanation: ExplainResponse | null;
  canUndo: boolean;
  onExplained: (res: ExplainResponse) => void;
  onAccept: () => void;
  /** Null when this kind of change has no form to reopen (a check-in, a moved due date). */
  onEdit: (() => void) | null;
  onUndo: () => void;
}

/**
 * Shown right after "Something came up": the diff at once, then the explanation streaming in.
 * Accept keeps the new plan; Edit reopens the form; Undo restores the old plan exactly.
 */
export function RebalanceCard({
  input,
  goals,
  result,
  change,
  summary,
  explanation,
  canUndo,
  onExplained,
  onAccept,
  onEdit,
  onUndo,
}: RebalanceCardProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [streamed, setStreamed] = useState('');

  // Latest values for the stream effect without restarting it.
  const latest = useRef({ goals, explanation, onExplained });
  useEffect(() => {
    latest.current = { goals, explanation, onExplained };
  });

  useEffect(() => {
    heading.current?.focus();
  }, [result]);

  useEffect(() => {
    if (latest.current.explanation || !change) return;
    const controller = new AbortController();
    setStreamed('');
    explainStream({ change, diff: result.diff, goals: latest.current.goals }, (text) => setStreamed(text), controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) latest.current.onExplained(res);
      })
      .catch(() => {
        // Aborted (undo, edit or leaving the page): nothing to show.
      });
    return () => controller.abort();
  }, [result, change]);

  const lines = diffLines(result, input);
  const text = explanation?.text ?? streamed;
  const writing = !explanation && !!change;

  return (
    <section
      aria-labelledby="rebalance-title"
      className="animate-rise rounded-2xl border border-brand-700/40 bg-paper-raised p-4 shadow-[0_1px_0_rgb(29_36_34/0.04),0_12px_32px_-20px_rgb(15_118_110/0.45)] sm:p-5"
    >
      <div className="mb-3 flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-800">
          <Icon name="refresh" size={18} />
        </span>
        <div className="min-w-0">
          <h2 ref={heading} id="rebalance-title" tabIndex={-1} className="font-display text-lg leading-snug font-semibold text-ink focus:outline-none">
            Your plan changed
          </h2>
          {summary ? <p className="mt-0.5 text-sm text-ink-soft">{summary}</p> : null}
        </div>
      </div>

      {result.diff.protectedTouched ? (
        <Banner tone="error" title="Protected time was changed" className="mb-3">
          This shouldn&apos;t happen. Undo this change to keep your protected time, and let us know.
        </Banner>
      ) : null}

      <DiffList lines={lines} unchanged={result.diff.protectedTouched ? null : unchangedLine(input)} />

      {change || explanation ? (
        <div className="mt-4 rounded-xl bg-paper-sunk/70 px-3.5 py-3" aria-live="polite" aria-busy={writing || undefined}>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-ink-muted">
            <Icon name="sparkle" size={14} />
            Why
          </p>
          {text ? (
            <p className="text-ink">{text}</p>
          ) : (
            <p className="animate-shimmer text-ink-soft">Writing explanation…</p>
          )}
          {explanation?.source === 'template' ? <p className="mt-1.5 text-xs text-ink-muted">Standard explanation</p> : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onAccept} icon={<Icon name="check" size={18} />}>
          Accept
        </Button>
        {onEdit ? (
          <Button variant="secondary" onClick={onEdit} disabled={!canUndo || !change}>
            Edit
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onUndo} disabled={!canUndo} icon={<Icon name="arrow-left" size={18} />}>
          Undo
        </Button>
      </div>
      {!canUndo ? (
        <p className="mt-2 text-sm text-ink-muted">Undo and Edit aren&apos;t available after the page reloads. Accept to keep this plan.</p>
      ) : null}
    </section>
  );
}
