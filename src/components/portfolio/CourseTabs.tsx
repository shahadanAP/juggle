import { useRef, type KeyboardEvent } from 'react';

export interface CourseTab {
  id: string;
  /** "FNCE 341", or "Applications". */
  code: string;
  /** The one figure to compare courses by, with a few words after it. */
  value: string;
  note: string;
  /** How far along, 0 to 1, drawn as a small bar. The words above say it too. */
  share: number;
}

/** One card per course, side by side. Pick one to see its details underneath. */
export function CourseTabs({
  tabs,
  selected,
  onSelect,
  label,
  panelId,
}: {
  tabs: CourseTab[];
  selected: string;
  onSelect: (id: string) => void;
  label: string;
  panelId: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const at = tabs.findIndex((t) => t.id === selected);

  function onKeyDown(e: KeyboardEvent) {
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + tabs.length) % tabs.length;
    onSelect(tabs[i].id);
    buttons.current[i]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex snap-x gap-2 overflow-x-auto p-0.5 sm:grid sm:auto-cols-fr sm:grid-flow-col sm:overflow-visible">
      {tabs.map((t, i) => {
        const on = t.id === selected;
        return (
          <button
            key={t.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${panelId}-${t.id}`}
            aria-selected={on}
            aria-controls={panelId}
            tabIndex={on || (at < 0 && i === 0) ? 0 : -1}
            onClick={() => onSelect(t.id)}
            className={`pressable min-w-28 shrink-0 snap-start rounded-card border-2 px-3 py-2 text-left sm:min-w-0 ${
              on ? 'border-brand-700 bg-brand-700 text-white shadow-card' : 'border-line bg-paper-raised text-ink hover:border-brand-300'
            }`}
          >
            <span className="block truncate text-xs font-bold">{t.code}</span>{' '}
            <span className="nums block truncate">
              <span className="font-display text-lg leading-tight font-extrabold">{t.value}</span>{' '}
              <span className={`text-xs ${on ? 'text-brand-100' : 'text-ink-muted'}`}>{t.note}</span>
            </span>
            <span aria-hidden="true" className={`mt-1.5 block h-1.5 overflow-hidden rounded-full ${on ? 'bg-white/25' : 'bg-paper-sunk'}`}>
              <span className={`block h-full rounded-full ${on ? 'bg-white' : 'bg-brand-600'}`} style={{ width: `${Math.min(1, Math.max(0, t.share)) * 100}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
