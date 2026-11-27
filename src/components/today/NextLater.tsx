import { useState } from 'react';
import { formatTime } from '../../lib/format';
import type { Course } from '../../types';
import { Icon } from '../ui';
import { CATEGORY } from '../week/category';
import { Sheet } from '../week/Sheet';
import type { Run } from './dayPlan';
import { runName, runText } from './runText';

const TILE =
  'group relative flex min-h-[104px] w-full flex-col overflow-hidden rounded-card border border-line bg-paper-raised p-3.5 pl-4 text-left shadow-card transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0';

/** What comes after the focus, as two tiles: the next thing, and everything later (one tap away). */
export function NextLater({
  next,
  later,
  runs,
  tz,
  courses,
  onPick,
  label = 'Next',
}: {
  next: Run | null;
  later: Run[];
  runs: Run[];
  tz: string;
  courses: Course[];
  onPick: (index: number) => void;
  /** "Next", or "After that" when the card above already shows what's next. */
  label?: string;
}) {
  const [listOpen, setListOpen] = useState(false);
  if (!next) return null;
  const t = runText(next, courses, tz);
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="button" className={`${TILE} border-l-[6px] ${CATEGORY[next.category].stripe}`} onClick={() => onPick(runs.indexOf(next))} aria-label={`${label}: ${runName(t)}`}>
        <span className="meta text-ink-muted">{label}</span>
        <span className="nums mt-1 font-display text-lg leading-none font-extrabold text-ink">{formatTime(next.start, tz)}</span>
        {t.code && t.code !== t.title ? <span className="mt-1.5 text-[11px] font-semibold text-ink-soft">{t.code}</span> : null}
        <span className={`${t.code && t.code !== t.title ? '' : 'mt-1.5 '}line-clamp-2 text-sm leading-snug font-semibold text-ink`}>{t.title}</span>
        <span className="nums mt-auto pt-1 text-xs text-ink-muted">
          {t.kind} · {t.length}
        </span>
      </button>

      {later.length > 0 ? (
        <button type="button" className={TILE} onClick={() => setListOpen(true)} aria-haspopup="dialog" aria-label={`Later today: ${later.length} more`}>
          <span className="meta text-ink-muted">Later</span>
          <span className="nums mt-1 font-display text-lg leading-none font-extrabold text-ink">+{later.length} more</span>
          <span aria-hidden="true" className="mt-2.5 flex flex-col gap-1">
            {later.slice(0, 3).map((r) => (
              <span key={r.key} className="flex items-center gap-1.5 text-xs text-ink-soft">
                <span className={`h-1.5 w-4 shrink-0 rounded-full ${CATEGORY[r.category].solid}`} />
                <span className="nums truncate">{formatTime(r.start, tz)} {runText(r, courses, tz).title}</span>
              </span>
            ))}
          </span>
        </button>
      ) : (
        <div className="flex min-h-[104px] flex-col justify-center rounded-card border border-dashed border-line-strong p-3.5 text-sm text-ink-muted">
          <Icon name="check" size={18} className="mb-1 text-ink-muted" />
          Nothing after that today
        </div>
      )}

      {listOpen ? (
        <Sheet title="Later today" description={`${later.length} more on your plan`} onClose={() => setListOpen(false)}>
          <ul className="space-y-1.5">
            {later.map((r) => {
              const rt = runText(r, courses, tz);
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(runs.indexOf(r));
                      setListOpen(false);
                    }}
                    className="flex min-h-12 w-full items-center gap-3 rounded-control border border-line px-3 py-2 text-left hover:bg-paper-sunk"
                  >
                    <span aria-hidden="true" className={`h-8 w-1.5 shrink-0 rounded-full ${CATEGORY[r.category].solid}`} />
                    <span className="nums w-16 shrink-0 text-sm font-bold text-ink">{formatTime(r.start, tz)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{rt.title}</span>
                      <span className="nums block text-xs text-ink-muted">{[rt.code !== rt.title ? rt.code : null, rt.kind, rt.length].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}
    </div>
  );
}
