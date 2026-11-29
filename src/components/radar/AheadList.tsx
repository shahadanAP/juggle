import { formatHours } from '../../lib/format';
import { Icon, type IconName } from '../ui';
import type { AheadItem, AheadMonth } from './aheadModel';

const KIND_ICON: Record<AheadItem['kind'], IconName> = { exam: 'tight', graded: 'calendar', application: 'briefcase' };
const KIND_LABEL: Record<AheadItem['kind'], string> = { exam: 'Exam', graded: 'Assignment', application: 'Application' };

function Row({ item }: { item: AheadItem }) {
  return (
    <li className={`flex items-center gap-3 rounded-card border border-line bg-paper-raised px-3 py-2.5 ${item.done ? 'opacity-60' : ''}`}>
      <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${item.kind === 'exam' ? 'bg-load-exam-soft text-load-exam' : 'bg-load-due-soft text-load-due-ink'}`}>
        <Icon name={KIND_ICON[item.kind]} size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold text-ink ${item.done ? 'line-through' : ''}`}>
          {item.code} {item.title}
        </p>
        <p className="text-xs text-ink-muted">
          {KIND_LABEL[item.kind]} · {item.date}
          {item.done ? ' · Done' : ''}
        </p>
      </div>
      {item.hours > 0 ? <span className="nums shrink-0 text-xs font-semibold text-ink-soft">{formatHours(item.hours)} prep</span> : null}
    </li>
  );
}

/**
 * Everything due across the whole term, month by month: the answer to "what is actually in that
 * week's bar", seen all at once rather than one week at a time. A done item stays, crossed off.
 */
export function AheadList({ months }: { months: AheadMonth[] }) {
  if (months.length === 0) {
    return <p className="rounded-card border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">Nothing dated yet. As deadlines and applications get real dates, they'll line up here.</p>;
  }
  return (
    <div className="space-y-5">
      {months.map((m) => (
        <section key={m.key} aria-labelledby={`ahead-${m.key}`}>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 id={`ahead-${m.key}`} className="font-display text-base font-extrabold text-ink">
              {m.label}
            </h3>
            {m.hours > 0 ? <span className="nums text-xs font-semibold text-ink-muted">{formatHours(m.hours)} of prep</span> : null}
          </div>
          <ul className="space-y-1.5">
            {m.items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
