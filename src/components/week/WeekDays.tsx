import { formatDate, formatDayTime, formatTimeRange } from '../../lib/format';
import type { ISODate, ISODateTime, PlanBlock } from '../../types';
import { Icon } from '../ui';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

const SURFACE: Record<WeekItem['kind'], string> = {
  block: 'border-l-brand-700 bg-paper-raised',
  class: 'border-l-info bg-info-bg/60',
  shift: 'border-l-tight bg-tight-bg/50',
  protected: 'border-l-ink-soft bg-paper-sunk',
  event: 'border-l-over bg-over-bg/50',
};

export interface WeekDaysProps {
  days: { date: ISODate; items: WeekItem[] }[];
  tz: string;
  today: ISODate;
  /** Blocks moved by the pending rebalance: id → old start. */
  movedFrom: Map<string, ISODateTime>;
  /** Blocks added by the pending rebalance. */
  addedIds: Set<string>;
  /** Disable pinning (while a rebalance is waiting for Accept / Undo). */
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
}

/** Day columns on desktop (md+), a day list on phones. */
export function WeekDays({ days, tz, today, movedFrom, addedIds, pinDisabled, onTogglePin }: WeekDaysProps) {
  return (
    <div className="space-y-4 md:grid md:grid-cols-7 md:gap-2 md:space-y-0">
      {days.map((day) => {
        const isToday = day.date === today;
        const headId = `day-${day.date}`;
        return (
          <section
            key={day.date}
            aria-labelledby={headId}
            className={`min-w-0 rounded-2xl md:rounded-xl md:border md:p-1.5 ${isToday ? 'md:border-brand-700/50 md:bg-brand-50/40' : 'md:border-line md:bg-paper/60'}`}
          >
            <h3 id={headId} className="mb-2 flex items-baseline gap-2 px-1 md:flex-col md:gap-0">
              <span className="font-display text-base font-semibold text-ink md:text-sm">{formatDate(day.date, tz, { weekday: true }).split(',')[0]}</span>{' '}
              <span className="text-sm text-ink-soft md:text-xs">{formatDate(day.date, tz, { weekday: false })}</span>{' '}
              {isToday ? (
                <span className="rounded-full bg-brand-700 px-2 py-0.5 text-xs font-bold text-white md:mt-1 md:self-start">Today</span>
              ) : null}
            </h3>
            {day.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line-strong px-3 py-3 text-sm text-ink-muted">Free day. Nothing planned.</p>
            ) : (
              <ul className="space-y-1.5">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <ItemCard
                      item={item}
                      tz={tz}
                      movedFrom={item.kind === 'block' ? movedFrom.get(item.block.id) : undefined}
                      added={item.kind === 'block' && addedIds.has(item.block.id)}
                      pinDisabled={pinDisabled}
                      onTogglePin={onTogglePin}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function ItemCard({
  item,
  tz,
  movedFrom,
  added,
  pinDisabled,
  onTogglePin,
}: {
  item: WeekItem;
  tz: string;
  movedFrom?: ISODateTime;
  added: boolean;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
}) {
  const projected = item.kind === 'shift' && item.projected;
  const changed = !!movedFrom || added;
  const border = projected ? 'border-dashed border-line-strong' : changed ? 'border-tight-line' : 'border-line';
  return (
    <div
      className={`rounded-xl border border-l-4 px-3 py-2 md:px-2 ${border} ${SURFACE[item.kind]} ${changed ? 'ring-2 ring-tight-line/60' : ''}`}
      data-kind={item.kind}
    >
      {/* Phones: details left, Pin on the right. Desktop columns: Pin under the details. */}
      <div className="flex items-start justify-between gap-2 md:block">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-bold text-ink-soft">
            <span>{itemKindLabel(item)}</span>
            {projected ? <span className="rounded border border-dashed border-line-strong px-1 font-bold text-ink-muted">est.</span> : null}
            {movedFrom ? <span className="rounded bg-tight-bg px-1 text-tight">Moved</span> : null}
            {added ? <span className="rounded bg-ok-bg px-1 text-ok">New</span> : null}
          </p>
          <p className="mt-0.5 text-sm leading-snug font-bold break-words text-ink">
            {item.kind === 'protected' ? `🔒 ${item.title}` : item.title}
          </p>
          <p className="nums text-sm text-ink-soft md:text-xs">{formatTimeRange(item.start, item.end, tz)}</p>
          {item.kind === 'class' ? <p className="truncate text-xs text-ink-muted">{item.detail}</p> : null}
          {movedFrom ? <p className="text-xs text-ink-soft">Was {formatDayTime(movedFrom, tz)}</p> : null}
          {item.kind === 'block' && item.block.pinned && !item.block.done ? (
            <p className="mt-0.5 text-xs font-bold text-brand-800">Pinned — Juggle won&apos;t move this</p>
          ) : null}
        </div>
        {item.kind === 'block' ? (
          <PinControl block={item.block} disabled={pinDisabled} onToggle={() => onTogglePin(item.block.id)} />
        ) : null}
      </div>
    </div>
  );
}

function PinControl({ block, disabled, onToggle }: { block: PlanBlock; disabled: boolean; onToggle: () => void }) {
  if (block.done) {
    return (
      <p className="flex shrink-0 items-center gap-1 pt-0.5 text-xs font-bold text-ok md:mt-1">
        <Icon name="check" size={12} />
        Done
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-label={`${block.pinned ? 'Unpin' : 'Pin'} ${block.title}`}
      title={disabled ? 'Accept or undo the change first' : undefined}
      className="-my-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-2 text-sm font-bold text-brand-800 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 md:-mx-1 md:my-0 md:justify-start md:px-1 md:text-xs"
    >
      {block.pinned ? 'Unpin' : 'Pin'}
    </button>
  );
}
