import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { ComingUp } from './ComingUp';
import { dueDetail } from './dueDetails';
import { DueSheet } from './DueSheet';
import { dueWithin } from './todayModel';

const DAYS_AHEAD = 14;
const SHOWN = 4;

/**
 * Home's next deadlines: the same rows as "Coming up" on the Today screen (date chip, what, when), so
 * both screens read the same. A row opens the deadline's details here.
 */
export function DueSoon({ input, schedule, today, now, tz }: { input: PlannerInput; schedule: ScheduleResult | null; today: ISODate; now: string; tz: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const all = dueWithin(input, today, DAYS_AHEAD).filter((d) => Date.parse(d.due) > Date.parse(now));
  if (all.length === 0) return null;
  const items = all.slice(0, SHOWN).map((d) => ({ detail: dueDetail(d, input, schedule, now), daysLeft: d.daysLeft }));
  const open = items.find((i) => i.detail.due.key === openKey)?.detail;
  const hidden = all.length - SHOWN;
  return (
    <div className="mb-6">
      <ComingUp
        title="Due soon"
        id="due-soon-title"
        items={items}
        tz={tz}
        onOpen={setOpenKey}
        more={
          hidden > 0 ? (
            <Link to="/week" className="flex min-h-11 items-center justify-between px-3 text-sm font-semibold text-brand-800 hover:bg-paper-sunk">
              {hidden} more in the next two weeks
              <Icon name="arrow-right" size={16} />
            </Link>
          ) : null
        }
      />
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </div>
  );
}
