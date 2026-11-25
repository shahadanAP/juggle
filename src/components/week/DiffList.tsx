import { useState } from 'react';
import { Button, Icon } from '../ui';
import type { DiffLine, DiffTag } from './weekText';

/** The tag words, in sentence case. Neutral on purpose: a move is neither good nor bad. */
const TAG_WORD: Record<DiffTag, string> = {
  MOVED: 'Moved',
  ADDED: 'Added',
  REMOVED: 'Removed',
  UNCHANGED: 'Unchanged',
};

const SHOW_FIRST = 6;

export interface DiffListProps {
  lines: DiffLine[];
  /** A closing "Unchanged" row: the protected time that stayed put (shown with a lock icon). */
  unchanged?: string | null;
  className?: string;
}

/**
 * The plan changes as a calm ledger: a tag column (Moved / Added / Removed / Unchanged) and, for
 * moves, the old time struck through next to the new one. Long lists are folded.
 */
export function DiffList({ lines, unchanged, className = '' }: DiffListProps) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? lines : lines.slice(0, SHOW_FIRST);
  return (
    <div className={className}>
      <ul className="divide-y divide-line rounded-control border border-line bg-paper-raised" aria-label="What changed">
        {lines.length === 0 ? (
          <li className="px-3 py-3 text-sm text-ink-soft">Nothing in your plan had to move.</li>
        ) : (
          visible.map((l) => <DiffRow key={l.key} line={l} />)
        )}
        {unchanged ? <UnchangedRow text={unchanged} /> : null}
      </ul>
      {lines.length > SHOW_FIRST ? (
        <Button variant="ghost" size="sm" className="mt-1 -ml-3.5" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${lines.length} changes`}
        </Button>
      ) : null}
    </div>
  );
}

const ROW = 'grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 px-3 py-2.5 text-sm';
const TAG = 'flex items-center gap-1.5 self-start pt-px text-[13px] text-ink-muted';

/**
 * One change. Screen readers (and text search) get the whole line in one piece, e.g.
 * "Moved: FNCE 341 midterm prep · Thu 2 pm → Sat 9 am"; the laid-out columns are visual only.
 */
function DiffRow({ line }: { line: DiffLine }) {
  const { tag, title, from, to, text } = line;
  return (
    <li className={ROW} data-tag={tag}>
      <span className="sr-only">{`${TAG_WORD[tag]}: ${text}`}</span>
      <span aria-hidden="true" className={TAG}>
        {TAG_WORD[tag]}
      </span>
      {title ? (
        <span aria-hidden="true" className="min-w-0">
          <span className={`block font-medium break-words ${tag === 'REMOVED' ? 'text-ink-soft' : 'text-ink'}`}>{title}</span>
          {from && to ? (
            <span className="nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
              <span className="text-ink-muted line-through decoration-ink-muted/60">{from}</span>
              <Icon name="arrow-right" size={14} className="shrink-0 text-ink-muted" />
              <span className="font-medium text-ink">{to}</span>
            </span>
          ) : to ? (
            <span className={`nums mt-0.5 block ${tag === 'REMOVED' ? 'text-ink-muted line-through decoration-ink-muted/60' : 'text-ink-soft'}`}>
              {to}
            </span>
          ) : null}
        </span>
      ) : (
        <span aria-hidden="true" className="min-w-0 text-ink">
          {text}
        </span>
      )}
    </li>
  );
}

function UnchangedRow({ text }: { text: string }) {
  return (
    <li className={`${ROW} bg-paper-sunk/50`} data-tag="UNCHANGED">
      <span className="sr-only">{`${TAG_WORD.UNCHANGED}: ${text} (protected time, never moved)`}</span>
      <span aria-hidden="true" className={TAG}>
        <Icon name="lock" size={14} className="shrink-0" />
        {TAG_WORD.UNCHANGED}
      </span>
      <span aria-hidden="true" className="min-w-0">
        <span className="block font-medium break-words text-ink">{text}</span>
        <span className="mt-0.5 block text-ink-muted">Protected time, never moved</span>
      </span>
    </li>
  );
}
