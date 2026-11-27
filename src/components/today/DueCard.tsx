import { formatHours, formatTime } from '../../lib/format';
import { Icon } from '../ui';
import { CATEGORY } from '../week/category';
import { GROUP_COLOR, type DueDetail } from './dueDetails';
import { timeLeft } from './dueText';

/** One deadline as a card: what kind of work (colour, icon and word), what, when, and how ready. */
export function DueCard({ detail, now, tz, onOpen }: { detail: DueDetail; now: string; tz: string; onOpen: () => void }) {
  const look = CATEGORY[GROUP_COLOR[detail.group]];
  const passed = Date.parse(detail.due.due) < Date.parse(now);
  const worth = detail.weightPct ? `Worth ${detail.weightPct}%` : detail.application ? detail.application.role : undefined;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="group flex h-full w-full flex-col overflow-hidden rounded-card border border-line bg-paper-raised text-left shadow-card transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-1 hover:shadow-float focus-visible:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold ${look.soft}`}>
        <span className={`grid size-7 shrink-0 place-items-center rounded-full text-white ${look.solid}`}>
          <Icon name={detail.icon} size={15} />
        </span>
        {detail.typeLabel}
      </span>
      <span className="flex flex-1 flex-col px-4 py-3.5">
        <span className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] break-words text-ink">{detail.title}</span>
        <span className="mt-1 text-sm text-ink-muted">{detail.course?.code ?? 'Application'}{worth ? ` · ${worth}` : ''}</span>
        <span className="mt-3 flex items-end justify-between gap-2">
          <span className="nums">
            <span className="block text-xs font-semibold text-ink-muted">Due</span>
            <span className="block text-lg font-bold text-ink">{formatTime(detail.due.due, tz)}</span>
          </span>
          <span className={`nums rounded-full px-2.5 py-1 text-sm font-bold whitespace-nowrap ${passed ? 'bg-paper-sunk text-ink-soft' : 'bg-due-now text-due-now-ink'}`}>
            {timeLeft(detail.due.due, now)}
          </span>
        </span>
        <span className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5 text-[13px] font-semibold text-ink-soft">
          <span className="nums">{detail.plannedHours > 0 ? `${formatHours(detail.plannedHours)} planned before it` : 'No more time planned'}</span>
          <Icon name="arrow-right" size={16} className="shrink-0 text-brand-700 transition-transform duration-200 group-hover:translate-x-1" />
        </span>
      </span>
    </button>
  );
}
