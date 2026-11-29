import { formatDate, formatTimeRange, hoursBetween } from '../../lib/format';
import { durationText } from './gridModel';
import type { Course } from '../../types';
import { Button, Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
import { blockCourse, classCourse } from './itemStyle';
import { Sheet } from './Sheet';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

function note(item: WeekItem): string | undefined {
  if (item.kind === 'shift') return item.projected ? 'An estimate from your usual week. Confirm your roster to make it exact.' : 'From your confirmed roster.';
  if (item.kind === 'protected') return 'Your time. Juggle never plans over it.';
  if (item.kind === 'block') return item.block.done ? 'You marked this done.' : item.block.pinned ? "Pinned: Juggle won't move this." : 'Juggle can move this if your week changes. Pin it to keep it here.';
  return undefined;
}

/** Everything about one item on the timetable, and what can be done with it. */
export function ItemSheet({
  item,
  tz,
  courses,
  pinDisabled,
  onTogglePin,
  onEdit,
  onClose,
}: {
  item: WeekItem;
  /** Opens the editor (fixed items ask to be unlocked there). */
  onEdit?: () => void;
  tz: string;
  courses: Course[];
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onClose: () => void;
}) {
  const look = CATEGORY[categoryOf(item)];
  const block = item.kind === 'block' ? item.block : undefined;
  const course = (block ? blockCourse(block, courses) : classCourse(item, courses))?.course;
  const facts = [
    ['Day', formatDate(item.start, tz)],
    ['Time', formatTimeRange(item.start, item.end, tz)],
    ['Length', durationText(hoursBetween(item.start, item.end))],
    ...(course ? [['Course', `${course.code} · ${course.name}`]] : []),
  ];
  const text = note(item);
  return (
    <Sheet
      title={item.title}
      onClose={onClose}
      footer={
        (block && !block.done) || onEdit ? (
          <div className="flex flex-wrap justify-end gap-2">
            {onEdit ? (
              <Button size="sm" variant="secondary" onClick={onEdit} icon={<Icon name={item.kind === 'class' ? 'lock' : 'settings'} size={14} />}>Edit
              </Button>
            ) : null}
            {block && !block.done ? (
              <Button size="sm" disabled={pinDisabled} onClick={() => onTogglePin(block.id)}>
                {block.pinned ? 'Unpin this block' : 'Pin this block'}
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      <p className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold ${look.soft}`}>
        <span aria-hidden="true" className={`size-3 rounded-full ${look.solid}`} />
        {itemKindLabel(item)}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-control bg-paper-sunk p-3 last:odd:col-span-2">
            <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
            <dd className="nums mt-0.5 font-bold break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {text ? <p className="mt-4 text-sm text-ink-soft">{text}</p> : null}
    </Sheet>
  );
}
