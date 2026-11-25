import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { CheckIn, ISODate, PlannerInput, RebalanceResult } from '../../types';
import { Banner, Button, Icon } from '../ui';
import { DiffList } from '../week/DiffList';
import { tzOf } from '../week/weekModel';
import { diffLines } from '../week/weekText';
import { answerCounts, carryLine, carrySummary } from './todayModel';

export interface CheckInResultProps {
  input: PlannerInput;
  checkin: CheckIn;
  result: RebalanceResult;
  today: ISODate;
  canUndo: boolean;
  /** Move focus here (right after saving, not on a later visit). */
  focus: boolean;
  onAccept: (line: string) => void;
  /** Omitted when the check-in is from an earlier day (its blocks aren't on the form any more). */
  onEdit?: () => void;
  onUndo: () => void;
}

/** Right after a check-in: the result line, what moved, and Accept / Change answers / Undo. */
export function CheckInResult({ input, checkin, result, today, canUndo, focus, onAccept, onEdit, onUndo }: CheckInResultProps) {
  const tz = tzOf(input);
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = carrySummary(checkin, result, tz);
  const line = carryLine(summary, today, tz);
  const lines = diffLines(result, input);

  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [result, focus]);

  return (
    <div className="mt-4 border-t border-line pt-4">
      <h3 ref={heading} tabIndex={-1} className="flex items-center gap-2 font-semibold text-ink focus:outline-none">
        <Icon name="check-circle" size={18} className="shrink-0 text-ok" />
        Checked in: {answerCounts(checkin.results)}
      </h3>
      <p role="status" className="mt-1 text-ink">
        {line}
      </p>
      {summary.unplacedH > 0 ? (
        <p className="mt-1 text-sm text-ink-soft">
          Juggle won&apos;t drop it.{' '}
          <Link to="/week" className="inline-flex min-h-11 items-center font-medium text-brand-800 underline underline-offset-2">
            See the options on This week
          </Link>
        </p>
      ) : null}
      {result.diff.protectedTouched ? (
        <Banner tone="error" title="Protected time was changed" className="mt-3">
          This shouldn&apos;t happen. Undo this check-in to keep your protected time, and let us know.
        </Banner>
      ) : null}
      {lines.length > 0 ? (
        <details className="mt-2">
          <summary className="nums min-h-11 cursor-pointer py-2.5 text-sm font-medium text-brand-800">
            What changed ({lines.length})
          </summary>
          <DiffList lines={lines} className="mt-1" />
        </details>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onAccept(line)} icon={<Icon name="check" size={16} />}>
          Accept
        </Button>
        {canUndo ? (
          <>
            {onEdit ? (
              <Button size="sm" variant="secondary" onClick={onEdit}>
                Change answers
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onUndo} icon={<Icon name="arrow-left" size={16} />}>
              Undo
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
