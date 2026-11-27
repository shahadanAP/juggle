import type { StudyMethodId } from '../../logic';
import { Icon } from '../ui';
import { EVIDENCE_SOURCE, METHODS } from './methods';

const BADGE = { 'Strong evidence': 'bg-ok-bg text-ok', 'Moderate evidence': 'bg-brand-50 text-brand-800', 'Popular routine': 'bg-highlight-soft text-ink', Default: 'bg-paper-sunk text-ink-soft' };

/** The methods as cards: pick one to see what it would do to the week. */
export function MethodPicker({ chosen, current, onChoose }: { chosen: StudyMethodId; current: StudyMethodId; onChoose: (id: StudyMethodId) => void }) {
  return (
    <div>
      <div role="radiogroup" aria-label="Study method" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {METHODS.map((m) => {
          const on = chosen === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChoose(m.id)}
              className={`flex flex-col rounded-card border p-4 text-left transition-[translate,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${on ? 'border-brand-700 bg-brand-50 ring-2 ring-brand-700' : 'border-line bg-paper-raised shadow-card'}`}
            >
              <span className="flex items-start justify-between gap-2">
                <span className={`grid size-11 place-items-center rounded-full ${on ? 'bg-brand-700 text-white' : 'bg-highlight text-ink'}`}>
                  <Icon name={m.icon} size={20} />
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${BADGE[m.evidence]}`}>{m.evidence}</span>
              </span>
              <span className="mt-3 font-display text-lg leading-tight font-extrabold text-ink">{m.name}</span>
              <span className="mt-0.5 text-sm text-ink-soft">{m.tagline}</span>
              <ul className="mt-3 space-y-1.5 text-[13px] text-ink-soft">
                {m.how.map((line) => (
                  <li key={line} className="flex gap-2">
                    <Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand-700" />
                    {line}
                  </li>
                ))}
              </ul>
              {current === m.id ? <span className="mt-3 text-xs font-bold text-brand-800">In use now</span> : null}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        Evidence labels follow a 2013 review of study techniques (
        <a href={EVIDENCE_SOURCE} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-800 underline">summary from the Association for Psychological Science</a>
        ).
      </p>
    </div>
  );
}
