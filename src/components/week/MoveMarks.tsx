// Where study went after a change, drawn on the day it left and the day it reached: an outline at the
// old time saying where it went, and the session gliding from there into its new time. The marks are
// part of the day column, so they scroll and resize with it.
import { useEffect, type RefObject } from 'react';
import { DateTime } from 'luxon';
import { toLocalDate } from '../../lib/format';
import type { ISODate } from '../../types';
import { Icon } from '../ui';
import { hourOn } from './gridModel';
import { moveSentence, showMoves, useShownMoves, hideMoves, type SessionMove, type Span } from './moves';

const GLIDE_MS = 2600;

export function MoveMarks({ date, tz, range: [first, last], hourPx }: { date: ISODate; tz: string; range: [number, number]; hourPx: number }) {
  const shown = useShownMoves();
  if (!shown?.marked) return null;
  const box = (span: Span) => {
    const from = Math.min(Math.max(hourOn(date, span.start, tz), first), last - 0.5);
    const to = Math.min(Math.max(hourOn(date, span.end, tz), from + 0.25), last);
    return { top: from * hourPx - first * hourPx + 1, height: Math.max(22, (to - from) * hourPx - 3) };
  };
  const on = (span: Span) => toLocalDate(span.start, tz) === date;
  /** "Tue 7 pm": short enough for a narrow day column. */
  const short = ({ start }: Span) => DateTime.fromISO(start, { zone: tz }).toFormat('ccc h:mm a', { locale: 'en-US' }).replace(':00', '').replace(/ (AM|PM)$/, (m) => m.toLowerCase());
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[320]">
      {shown.moves.flatMap((m, i) =>
        m.from.filter(on).map((span) => (
          <div key={`${shown.id}:was:${i}:${span.start}`} data-move-from={i} className="juggle-was absolute inset-x-0.5 overflow-hidden rounded-[8px] border-2 border-dashed border-ink/60 bg-paper-raised/90 px-1 py-0.5 text-[11px] leading-tight font-bold text-ink-soft shadow-card" style={box(span)}>
            <span className="block truncate">Was</span>
            <span className="block text-ink">{m.to.length ? <><Icon name="arrow-right" size={10} className="mr-0.5 inline" />{short(m.to[0])}</> : 'No free time'}</span>
          </div>
        )),
      )}
      {shown.moves.flatMap((m, i) =>
        m.to.filter(on).map((span) => (
          <div key={`${shown.id}:to:${i}:${span.start}`} data-move-to={i} className="juggle-move absolute inset-x-0.5 overflow-hidden rounded-[8px] bg-brand-700 px-1 py-0.5 text-[11px] leading-tight font-bold text-white" style={box(span)}>
            <span className="block truncate">Moved</span>
            <span className="line-clamp-2 font-semibold">{m.title}</span>
          </div>
        )),
      )}
    </div>
  );
}

/** Glides each moved session from where it was into its new time, once the marks are drawn. */
export function useMoveGlide(root: RefObject<HTMLElement | null>, layout: unknown) {
  const shown = useShownMoves();
  const playing = shown?.marked ? shown.id : 0;
  useEffect(() => {
    const el = root.current;
    if (!el || !playing || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const running: Animation[] = [];
    const frame = requestAnimationFrame(() => {
      el.querySelectorAll<HTMLElement>('[data-move-to]').forEach((to, order) => {
        if (typeof to.animate !== 'function') return;
        const timing = { duration: GLIDE_MS, iterations: 2, delay: order * 350, easing: 'linear', fill: 'both' as const };
        const here = to.getBoundingClientRect();
        // The day on show on a phone may not include where it was: it fades in then.
        const was = [...el.querySelectorAll<HTMLElement>(`[data-move-from="${to.dataset.moveTo}"]`)].map((f) => f.getBoundingClientRect()).find((r) => r.width > 0);
        if (!was || !here.width) {
          running.push(to.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 0, offset: 0.2 }, { opacity: 1, transform: 'none', offset: 0.6 }, { opacity: 1 }], timing));
          return;
        }
        const at = `translate(${was.right - here.right}px, ${was.top - here.top}px)`;
        running.push(
          to.animate(
            [
              { transform: at, offset: 0 },
              { transform: at, offset: 0.2, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
              { transform: 'none', offset: 0.7 },
              { transform: 'none', offset: 1 },
            ],
            timing,
          ),
        );
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      running.forEach((a) => a.cancel());
    };
  }, [playing, layout]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The same moves in words above the grid, to read at leisure or play again. */
export function MoveList({ tz, onShow }: { tz: string; onShow: (move: SessionMove) => void }) {
  const shown = useShownMoves();
  if (!shown) return null;
  return (
    <section aria-label="What moved" className="rounded-card border border-brand-300 bg-paper-raised px-3 py-2 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold text-ink">What moved</p>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => {
              onShow(shown.moves[0]);
              showMoves(shown.moves);
            }}
            className="min-h-9 rounded-full px-3 text-[13px] font-bold text-brand-700 hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700"
          >
            Show again
          </button>
          <button type="button" aria-label="Close what moved" onClick={hideMoves} className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700">
            <Icon name="x" size={15} />
          </button>
        </div>
      </div>
      <ul className="max-h-24 space-y-0.5 overflow-y-auto text-[13px] text-ink-soft" data-lenis-prevent>
        {shown.moves.map((m) => (
          <li key={`${m.title}:${m.from[0].start}`}>{moveSentence(m, tz)}</li>
        ))}
      </ul>
    </section>
  );
}
