import { Icon } from '../ui';
import { DUE_STYLE, CATEGORY } from '../week/category';
import { TYPE } from '../today/dueDetails';
import type { Deadline } from './deadlinesModel';
import { spotKey } from '../rescue/spotKeys';

/** The calendar's own colours: exams pink, every other deadline magenta. The type is always written. */
export const toneOf = (d: Deadline) => (d.exam ? CATEGORY.exam.block : DUE_STYLE.block);

export const describe = (d: Deadline) => `${d.code}, ${d.title}, ${d.typeLabel}${d.weightPct ? `, ${d.weightPct}% of the grade` : ''}${d.done ? ', done' : ''}`;

/** One deadline on its day. */
export function DeadlineCard({ item, onOpen }: { item: Deadline; onOpen: (id: string) => void }) {
  const faded = item.done || item.daysLeft < 0;
  return (
    <button
      type="button"
      data-spot={spotKey('deadline', item.id)}
      onClick={() => onOpen(item.id)}
      aria-label={describe(item)}
      className={`w-full rounded-[8px] border-l-[3px] px-2 py-1.5 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${toneOf(item)} ${faded ? 'opacity-55' : ''}`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="truncate text-[11px] font-extrabold">{item.code}</span>
        <Icon name={item.done ? 'check' : TYPE[item.type].icon} size={12} className="shrink-0" />
      </span>
      <span className={`mt-0.5 line-clamp-3 text-[13px] leading-tight font-bold break-words text-ink ${item.done ? 'line-through' : ''}`}>{item.title}</span>
      <span className="nums mt-1 block text-[11px] font-semibold">
        {item.weightPct ? `${item.weightPct}%` : item.typeLabel}
        {item.time ? ` · ${item.time}` : ''}
      </span>
    </button>
  );
}
