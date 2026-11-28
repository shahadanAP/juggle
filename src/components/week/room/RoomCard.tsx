import type { RoomPlan } from '../../../logic';
import { formatHours } from '../../../lib/format';
import { Button, Icon } from '../../ui';
import { costText, PLAN_NAME } from './roomText';

/** One way to make room: what it fits, what it changes, and one button to take it. */
export function RoomCard({ plan, disabled, onApply }: { plan: RoomPlan; disabled: boolean; onApply: () => void }) {
  const name = PLAN_NAME[plan.id];
  return (
    <li className="flex w-64 shrink-0 snap-start flex-col rounded-card border border-line bg-paper-raised p-4 sm:w-auto">
      <h4 className="font-display text-base font-extrabold text-ink">{name}</h4>
      <p className="nums mt-2 font-display text-[28px] leading-none font-black text-brand-800">+{formatHours(plan.placedH)}</p>
      <p className="nums mt-1 text-sm text-ink-muted">{plan.leftH > 0 ? `${formatHours(plan.leftH)} still left` : 'Everything fits'}</p>
      <ul aria-label={`What "${name}" changes`} className="mt-3 flex-1 space-y-1.5 text-sm text-ink-soft">
        {plan.costs.length === 0 ? <li>Only study sessions move.</li> : null}
        {plan.costs.map((cost, i) => (
          <li key={i} className="flex gap-2">
            <Icon name="refresh" size={14} className="mt-1 shrink-0 text-ink-muted" />
            <span>{costText(cost)}</span>
          </li>
        ))}
      </ul>
      <Button size="sm" className="mt-4" disabled={disabled} onClick={onApply} aria-label={`Apply "${name}"`}>
        Apply
      </Button>
    </li>
  );
}
