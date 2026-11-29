import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { StudyMethodId } from '../../logic';
import { Icon } from '../ui';
import { EVIDENCE_SOURCE, METHODS, methodInfo } from './methods';

const BADGE = { 'Strong evidence': 'bg-ok-bg text-ok', 'Moderate evidence': 'bg-brand-50 text-brand-800', 'Popular routine': 'bg-highlight-soft text-ink', Default: 'bg-paper-sunk text-ink-soft' };
/** Short badge words for the small tiles (the full label is read out). */
const SHORT = { 'Strong evidence': 'Strong', 'Moderate evidence': 'Moderate', 'Popular routine': 'Popular', Default: 'Default' };

/**
 * The methods as a grid of small tiles (a radio group: arrow keys move, one tab stop). The chosen
 * method's tagline and how it works show once, under the grid.
 */
export function MethodPicker({ chosen, current, onChoose }: { chosen: StudyMethodId; current: StudyMethodId; onChoose: (id: StudyMethodId) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const info = methodInfo(chosen);

  // Point the detail panel's caret at the chosen tile (the phone row scrolls, so measure it).
  useLayoutEffect(() => {
    const row = group.current;
    const place = () => {
      const tile = row?.querySelector<HTMLElement>(`[data-method="${chosen}"]`);
      const box = panel.current?.getBoundingClientRect();
      if (!tile || !box) return;
      const t = tile.getBoundingClientRect();
      setCaret(Math.min(Math.max(t.left + t.width / 2 - box.left, 16), box.width - 16));
    };
    // On a phone the row scrolls: bring the chosen method into view without moving the page.
    const tile = row?.querySelector<HTMLElement>(`[data-method="${chosen}"]`);
    if (row && tile && row.scrollWidth > row.clientWidth) {
      const r = row.getBoundingClientRect();
      const t = tile.getBoundingClientRect();
      row.scrollLeft += t.left - r.left - (r.width - t.width) / 2;
    }
    place();
    row?.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      row?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [chosen]);

  function onKey(e: KeyboardEvent, index: number) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? METHODS.length - 1 : (index + step + METHODS.length) % METHODS.length;
    onChoose(METHODS[next].id);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div>
      <div ref={group} role="radiogroup" aria-label="Study method" className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 pt-0.5 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
        {METHODS.map((m, i) => {
          const on = chosen === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={m.name}
              aria-describedby={`method-${m.id}-about`}
              tabIndex={on ? 0 : -1}
              data-method={m.id}
              onClick={() => onChoose(m.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`relative flex min-h-[120px] w-[132px] shrink-0 snap-start flex-col sm:w-auto items-start gap-2 rounded-card border p-3 text-left transition-[translate,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
                on ? 'border-brand-700 bg-brand-50 ring-2 ring-brand-700' : 'border-line bg-paper-raised shadow-card'
              }`}
            >
              <span className="flex w-full items-start justify-between gap-2">
                <span aria-hidden="true" className={`grid size-10 place-items-center rounded-full ${on ? 'bg-highlight text-ink' : 'bg-brand-50 text-brand-700'}`}>
                  <Icon name={m.icon} size={18} />
                </span>
                {current === m.id ? <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-bold text-white">In use</span> : null}
              </span>
              <span className="font-display text-[15px] leading-tight font-extrabold text-ink">{m.name}</span>
              <span className={`mt-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${BADGE[m.evidence]}`}>{SHORT[m.evidence]}</span>
              <span id={`method-${m.id}-about`} className="sr-only">
                {m.evidence}. {m.tagline}. {m.how.join('. ')}.{current === m.id ? ' In use now.' : ''}
              </span>
            </button>
          );
        })}
      </div>
      <div ref={panel} aria-live="polite" className="relative mt-3 rounded-card border border-brand-200 bg-brand-50 p-4">
        {caret !== null ? (
          <span
            aria-hidden="true"
            className="absolute -top-[6px] size-[10px] -translate-x-1/2 rotate-45 border-t border-l border-brand-200 bg-brand-50"
            style={{ left: caret }}
          />
        ) : null}
        <p className="font-semibold text-ink">
          {info.name}: <span className="font-normal text-ink-soft">{info.tagline}</span>
        </p>
        <ul className="mt-2 grid gap-1.5 text-sm text-ink-soft sm:grid-cols-2">
          {info.how.map((line) => (
            <li key={line} className="flex gap-2">
              <Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand-700" />
              {line}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-muted">
          <span className="font-semibold">{info.evidence}.</span> Labels follow a 2013 review of study techniques (
          <a href={EVIDENCE_SOURCE} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-800 underline">
            summary from the Association for Psychological Science
          </a>
          ).
        </p>
      </div>
    </div>
  );
}
