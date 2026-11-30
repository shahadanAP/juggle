import { Icon } from '../ui';
import { TYPE } from '../today/dueDetails';
import { shortDate, type Deadline } from './deadlinesModel';
import { spotKey } from '../rescue/spotKeys';

const DAY_TONES = [
  { card: 'bg-day-1-soft text-day-1-ink border-l-day-1', dot: 'bg-day-1' }, // Monday: sage
  { card: 'bg-day-2-soft text-day-2-ink border-l-day-2', dot: 'bg-day-2' }, // Tuesday: teal
  { card: 'bg-day-3-soft text-day-3-ink border-l-day-3', dot: 'bg-day-3' }, // Wednesday: olive
  { card: 'bg-day-4-soft text-day-4-ink border-l-day-4', dot: 'bg-day-4' }, // Thursday: lavender
  { card: 'bg-day-5-soft text-day-5-ink border-l-day-5', dot: 'bg-day-5' }, // Friday: sand
  { card: 'bg-day-6-soft text-day-6-ink border-l-day-6', dot: 'bg-day-6' }, // Saturday: slate
  { card: 'bg-day-7-soft text-day-7-ink border-l-day-7', dot: 'bg-day-7' }, // Sunday: clay
] as const;

/** The day of week owns the colour, shared by its date dots and deadline cards. */
export function dayTone(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return DAY_TONES[(weekday + 6) % 7];
}

export const toneOf = (d: Deadline) => dayTone(d.date).card;

export const describe = (d: Deadline) => `${d.code}, ${d.title}, ${d.typeLabel}${d.weightPct ? `, ${d.weightPct}% of the grade` : ''}${d.done ? ', done' : ''}`;

/** One deadline on its day. */
export function DeadlineCard({ item, onOpen, showDate = false }: { item: Deadline; onOpen: (id: string) => void; showDate?: boolean }) {
  const faded = item.done || item.daysLeft < 0;
  const dateLabel = shortDate(item.date, 'ccc, LLL d');
  return (
    <button
      type="button"
      data-spot={spotKey('deadline', item.id)}
      data-spot-tone={item.exam ? 'exam' : 'due'}
      onClick={() => onOpen(item.id)}
      aria-label={`${describe(item)}${showDate ? `, due ${dateLabel}` : ''}`}
      className={`w-full rounded-[8px] border-l-[3px] px-2 py-1.5 text-left transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${toneOf(item)} ${faded ? 'opacity-55' : ''}`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="truncate text-[11px] font-extrabold">{item.code}</span>
        <Icon name={item.done ? 'check' : TYPE[item.type].icon} size={12} className="shrink-0" />
      </span>
      <span className={`mt-0.5 line-clamp-3 text-[13px] leading-tight font-bold break-words text-ink ${item.done ? 'line-through' : ''}`}>{item.title}</span>
      {showDate ? <span className="mt-1 block text-[11px] font-semibold text-ink-muted">{dateLabel} · {item.typeLabel}</span> : null}
      <span className="nums mt-1 block text-[11px] font-semibold">
        {item.weightPct ? `${item.weightPct}%` : item.typeLabel}
        {item.time ? ` · ${item.time}` : ''}
      </span>
    </button>
  );
}
