import { useState } from 'react';
import { Icon } from '../ui';

/**
 * Changes waiting to go on the calendar, as one bar at the foot of the screen: what changed in a
 * line, the full list on request, and a single Save. Nothing else to answer.
 */
export function SaveBar({ lines, waiting, onSave, onDiscard, onReplay }: { lines: string[]; waiting: boolean; onSave: () => void; onDiscard: () => void; onReplay: () => void }) {
  const [open, setOpen] = useState(false);
  const count = Math.max(1, lines.length);
  return (
    <div role="region" aria-label="Unsaved changes" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-[445] mx-auto max-w-2xl lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:w-[min(42rem,calc(100vw-24rem))] lg:-translate-x-1/2 xl:right-[calc(1rem+var(--chat-dock,0px))] xl:left-[17rem] xl:w-auto xl:translate-x-0">
      {open && lines.length ? (
        <ul id="save-bar-list" className="mb-2 max-h-[40dvh] space-y-1 overflow-y-auto rounded-panel border border-line bg-paper-raised p-3 text-sm text-ink shadow-float" data-lenis-prevent>
          {lines.map((line) => (
            <li key={line} className="flex gap-1.5"><Icon name="arrow-right" size={14} className="mt-0.5 shrink-0 text-brand-700" />{line}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 rounded-panel bg-ink p-2 pl-4 text-white shadow-float">
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-extrabold">Not saved yet</span>
          <span className="text-white/75"> · {count} change{count === 1 ? '' : 's'} on this plan</span>
        </p>
        {lines.length ? (
          <button type="button" aria-expanded={open} aria-controls="save-bar-list" onClick={() => setOpen((o) => !o)} className="min-h-10 rounded-full px-3 text-sm font-bold text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
            {open ? 'Hide' : 'What changed'}
          </button>
        ) : null}
        <button type="button" onClick={onReplay} className="min-h-10 rounded-full px-3 text-sm font-bold text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">Show the moves</button>
        <button type="button" onClick={onDiscard} className="min-h-10 rounded-full px-3 text-sm font-bold text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">Discard</button>
        <button type="button" onClick={onSave} disabled={waiting} title={waiting ? 'Answer the question about the overlap first' : undefined} className="min-h-10 rounded-full bg-white px-4 text-sm font-extrabold text-ink hover:bg-white/90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          Save to calendar
        </button>
      </div>
    </div>
  );
}
