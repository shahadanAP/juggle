import { DateTime } from 'luxon';
import { formatTime } from '../../lib/format';
import type { ISODate, ISODateTime } from '../../types';
import { KIND } from '../radar/kinds';
import type { DueDetail } from '../today/dueDetails';
import { Icon } from '../ui';
import { dueTone } from './dueTone';
import { dueSpot, spots } from '../rescue/spotKeys';

const dueLabel = (d: DueDetail) => [d.course?.code, d.title].filter(Boolean).join(' ');
const kindOf = (d: DueDetail) => (d.exam ? 'exam' : d.application ? 'application' : 'graded');
const CHIP = 'inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-[7px] px-1.5 text-[11px] font-bold transition-[filter] hover:brightness-95';

/**
 * What is due on one day, in one line: each deadline as a chip in its kind's colour. An overview
 * column folds several into one count; a wide column (`detail`) lists them all.
 */
export function DueCell({
  due,
  detail,
  today,
  now,
  tz,
  onOpen,
  onOpenMany,
}: {
  due: DueDetail[];
  detail: boolean;
  today: ISODate;
  now: ISODateTime;
  tz: string;
  onOpen: (due: DueDetail) => void;
  onOpenMany: (due: DueDetail[]) => void;
}) {
  const spoken = (d: DueDetail) => `${dueLabel(d)}, due ${DateTime.fromISO(d.due.due, { zone: tz }).toFormat('ccc', { locale: 'en-US' })} ${formatTime(d.due.due, tz)}`;
  const urgent = (d: DueDetail) => ['now', 'today'].includes(dueTone(d.due.due, today, tz, now));
  const folded = !detail && due.length > 1;
  // A folded chip takes the colour of its most important deadline: an exam, if there is one.
  const lead = due.find((d) => d.exam) ?? due[0];
  return (
    <ul aria-label="Due" className="flex h-8 items-center gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
      {folded ? (
        <li className="min-w-0" data-spot={spots(...due.map((d) => dueSpot(d.due.key)))}>
          <button type="button" aria-haspopup="dialog" onClick={() => onOpenMany(due)} aria-label={`${due.length} due: ${due.map(dueLabel).join(', ')}`} title={due.map(spoken).join('\n')} className={`${CHIP} ${KIND[kindOf(lead)].tint}`}>
            {due.some(urgent) ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-due-now" /> : null}
            <Icon name={KIND[kindOf(lead)].icon} size={11} className="shrink-0" />
            <span className="nums truncate">{due.length} due</span>
          </button>
        </li>
      ) : (
        due.map((d) => (
          <li key={d.due.key} data-spot={dueSpot(d.due.key)} className={detail ? 'shrink-0' : 'min-w-0'}>
            <button type="button" aria-haspopup="dialog" onClick={() => onOpen(d)} aria-label={spoken(d)} title={spoken(d)} className={`${CHIP} ${KIND[kindOf(d)].tint} ${dueTone(d.due.due, today, tz, now) === 'past' ? 'opacity-55' : ''}`}>
              {urgent(d) ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-due-now" /> : null}
              <Icon name={KIND[kindOf(d)].icon} size={11} className="shrink-0" />
              <span className="truncate">{dueLabel(d)}</span>
            </button>
          </li>
        ))
      )}
    </ul>
  );
}
