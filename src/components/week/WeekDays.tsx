import { formatDate, formatDayTime, formatTimeRange } from '../../lib/format';
import type { Course, ISODate, ISODateTime, PlanBlock } from '../../types';
import { Icon } from '../ui';
import { BLOCK_ICON, ITEM_ICON, PROTECTED_STRIPES, blockCourse, classCourse } from './itemStyle';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

/**
 * Study blocks are sticky notes in their course colour (left stripe, soft fill, course code chip).
 * Everything else stays neutral and gets its own icon and surface: classes on white, shifts on
 * grey paper (dashed while estimated), protected time striped with a lock, events with a dark rule.
 * Every item also prints its kind as a word, so nothing depends on colour.
 */
const NEUTRAL: Record<Exclude<WeekItem['kind'], 'block'>, string> = {
  class: 'border-l-ink-soft bg-paper-raised',
  shift: 'border-l-ink-muted bg-paper-sunk',
  protected: 'border-l-line-strong bg-paper-sunk',
  event: 'border-l-ink bg-paper-raised',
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
  /** The plan's courses, for course colours. */
  courses?: Course[];
}

/** Day columns on desktop (md+), a day list on phones. Today's column is tinted pen blue. */
export function WeekDays({ days, tz, today, movedFrom, addedIds, pinDisabled, onTogglePin, courses = [] }: WeekDaysProps) {
  return (
    <div className="space-y-4 md:grid md:grid-cols-7 md:gap-2 md:space-y-0">
      {days.map((day) => {
        const isToday = day.date === today;
        const headId = `day-${day.date}`;
        return (
          <section
            key={day.date}
            aria-labelledby={headId}
            className={`min-w-0 rounded-card ${
              isToday
                ? 'border-2 border-brand-700 bg-brand-50 p-2 shadow-card'
                : 'md:border md:border-line md:bg-paper-raised/60 md:p-2'
            }`}
          >
            <h3 id={headId} className="mb-2 flex items-baseline gap-2 px-1 md:flex-col md:gap-0.5">
              <span className={`font-display text-lg leading-tight font-bold md:text-base ${isToday ? 'text-brand-800' : 'text-ink'}`}>
                {formatDate(day.date, tz, { weekday: true }).split(',')[0]}
              </span>{' '}
              <span className="nums text-sm text-ink-soft md:text-xs">{formatDate(day.date, tz, { weekday: false })}</span>{' '}
              {isToday ? (
                <span className="rounded-full bg-brand-700 px-2 py-px text-xs font-semibold text-white">Today</span>
              ) : null}
            </h3>
            {day.items.length === 0 ? (
              <p className="rounded-control border border-dashed border-line-strong px-3 py-3 text-sm text-ink-muted">Free day. Nothing planned.</p>
            ) : (
              <ul className="space-y-1.5">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <ItemCard
                      item={item}
                      tz={tz}
                      courses={courses}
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
  courses,
  movedFrom,
  added,
  pinDisabled,
  onTogglePin,
}: {
  item: WeekItem;
  tz: string;
  courses: Course[];
  movedFrom?: ISODateTime;
  added: boolean;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
}) {
  const projected = item.kind === 'shift' && item.projected;
  const changed = !!movedFrom || added;
  const course = item.kind === 'block' ? blockCourse(item.block, courses) : classCourse(item, courses);
  const surface =
    item.kind === 'block'
      ? course
        ? `${course.cls.stripe} ${course.cls.fill}`
        : 'border-l-brand-700 bg-brand-50'
      : NEUTRAL[item.kind];
  const border = projected ? 'border-dashed border-line-strong' : item.kind === 'block' ? 'border-transparent' : 'border-line';
  const icon = item.kind === 'block' ? (course ? null : BLOCK_ICON[item.block.kind]) : ITEM_ICON[item.kind];

  return (
    <div
      className={`rounded-control border border-l-4 px-3 py-2 md:px-2 ${border} ${surface} ${changed ? 'ring-2 ring-brand-700 ring-offset-1' : ''}`}
      style={item.kind === 'protected' ? { backgroundImage: PROTECTED_STRIPES } : undefined}
      data-kind={item.kind}
    >
      {/* Phones: details left, Pin on the right. Desktop columns: Pin under the details. */}
      <div className="flex items-start justify-between gap-2 md:block">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium text-ink-soft">
            {icon ? <Icon name={icon} size={13} className="shrink-0" /> : null}
            {item.kind === 'class' && course ? (
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full bg-current ${course.cls.text}`} />
            ) : null}
            <span>{itemKindLabel(item)}</span>
            {item.kind === 'block' && course ? (
              <span className={`rounded-full bg-paper-raised/85 px-1.5 font-bold ${course.cls.text}`}>{course.course.code}</span>
            ) : null}
            {projected ? <span className="rounded-[4px] border border-dashed border-line-strong px-1 text-ink-muted">est.</span> : null}
            {movedFrom ? <span className="rounded-[4px] bg-brand-700 px-1 text-white">Moved</span> : null}
            {added ? <span className="rounded-[4px] bg-brand-700 px-1 text-white">New</span> : null}
          </p>
          <p className="mt-0.5 text-sm leading-snug font-semibold break-words text-ink">
            {item.kind === 'protected' ? <Icon name="lock" size={14} className="mr-1 inline -translate-y-px text-ink-soft" /> : null}
            {item.title}
          </p>
          <p className="nums text-sm text-ink-soft md:text-xs">{formatTimeRange(item.start, item.end, tz)}</p>
          {item.kind === 'class' ? <p className="truncate text-xs text-ink-muted">{item.detail}</p> : null}
          {movedFrom ? <p className="text-xs text-ink-soft">Was {formatDayTime(movedFrom, tz)}</p> : null}
          {item.kind === 'block' && item.block.pinned && !item.block.done ? (
            <p className="mt-0.5 text-xs font-medium text-brand-800">Pinned — Juggle won&apos;t move this</p>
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
      <p className="flex shrink-0 items-center gap-1 pt-0.5 text-xs font-semibold text-ok md:mt-1">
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
      className="-my-1 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-2 text-sm font-semibold text-brand-800 transition-colors hover:bg-paper-raised/80 disabled:cursor-not-allowed disabled:opacity-50 md:-mx-1 md:my-0 md:justify-start md:px-1 md:text-xs"
    >
      {block.pinned ? 'Unpin' : 'Pin'}
    </button>
  );
}
