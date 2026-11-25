import { useState } from 'react';
import { Button } from '../ui';
import type { DiffLine, DiffTag } from './weekText';

const TAG_STYLE: Record<DiffTag, string> = {
  MOVED: 'border-tight-line bg-tight-bg text-tight',
  ADDED: 'border-ok-line bg-ok-bg text-ok',
  REMOVED: 'border-over-line bg-over-bg text-over',
  UNCHANGED: 'border-line-strong bg-paper-sunk text-ink-soft',
};

const SHOW_FIRST = 6;

export interface DiffListProps {
  lines: DiffLine[];
  /** A closing "UNCHANGED" row (protected time). */
  unchanged?: string | null;
  className?: string;
}

/** The plan changes as tagged rows (MOVED / ADDED / REMOVED / UNCHANGED), long lists folded. */
export function DiffList({ lines, unchanged, className = '' }: DiffListProps) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? lines : lines.slice(0, SHOW_FIRST);
  return (
    <div className={className}>
      <ul className="space-y-1.5" aria-label="What changed">
        {lines.length === 0 ? (
          <li className="rounded-xl bg-paper-sunk/70 px-3 py-2 text-sm text-ink">Nothing in your plan had to move.</li>
        ) : (
          visible.map((l) => <DiffRow key={l.key} tag={l.tag} text={l.text} />)
        )}
        {unchanged ? <DiffRow tag="UNCHANGED" text={unchanged} /> : null}
      </ul>
      {lines.length > SHOW_FIRST ? (
        <Button variant="ghost" size="sm" className="mt-1" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${lines.length} changes`}
        </Button>
      ) : null}
    </div>
  );
}

function DiffRow({ tag, text }: { tag: DiffTag; text: string }) {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <span className={`mt-px inline-flex w-[5.75rem] shrink-0 justify-center rounded border px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wide ${TAG_STYLE[tag]}`}>
        {tag}
      </span>{' '}
      <span className="min-w-0 pt-0.5 text-ink">{text}</span>
    </li>
  );
}
