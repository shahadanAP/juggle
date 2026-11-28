import { useState } from 'react';
import { gradeOutlook } from '../../logic/gradePlan';
import type { Course, GradeEntry } from '../../types';
import { Button } from '../ui';
import { pct, pctNeeded } from './gradeText';

/** "What if": try a mark on one item at a time and see what the rest then needs. Nothing is saved. */
export function TryMarks({ course, grades, target }: { course: Course; grades: GradeEntry[]; target: number }) {
  const open = course.deliverables.filter((d) => d.weightPct > 0 && !grades.some((g) => g.deliverableId === d.id));
  const [picked, setPicked] = useState(open[0]?.id);
  const [tried, setTried] = useState<Record<string, number>>({});
  const item = open.find((d) => d.id === picked) ?? open[0];
  const numbers = gradeOutlook(course, grades, target, tried);
  const { neededPct, triedPct } = numbers;
  if (!item) return <p className="text-center text-ink-soft">Everything is graded, so there is nothing left to try.</p>;
  const value = tried[item.id] ?? Math.round(Math.min(100, Math.max(0, neededPct ?? target)));

  return (
    <div className="space-y-4 text-center">
      <p className="meta text-brand-700">What if · not saved</p>
      <div role="group" aria-label="Item to try" className="flex flex-wrap justify-center gap-2">
        {open.map((d) => (
          <button
            key={d.id}
            type="button"
            aria-pressed={d.id === item.id}
            onClick={() => setPicked(d.id)}
            className={`min-h-10 rounded-full border-2 px-3 text-sm font-semibold ${d.id === item.id ? 'border-brand-700 bg-brand-700 text-white' : 'border-line text-ink-soft hover:border-brand-600'}`}
          >
            {d.title}
            {tried[d.id] !== undefined ? ` ${tried[d.id]}%` : ''}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-4">
        <input
          type="range"
          min={0}
          max={100}
          aria-label={`Try a mark for ${item.title}`}
          aria-valuetext={tried[item.id] === undefined ? 'Not tried' : `${value}%`}
          value={value}
          onChange={(e) => setTried((t) => ({ ...t, [item.id]: Number(e.target.value) }))}
          className="h-11 min-w-0 flex-1 accent-brand-700"
        />
        <span className="nums w-14 text-right font-display text-xl font-extrabold text-ink">{tried[item.id] === undefined ? '–' : `${value}%`}</span>
      </div>
      <div role="status" className="rounded-card border-2 border-dashed border-brand-600 px-4 py-3">
        <p className="font-medium text-ink">
          <span className="nums block font-display text-[44px] leading-none font-extrabold text-brand-800">
            {neededPct !== null ? (neededPct <= 0 ? '0%' : pctNeeded(neededPct)) : pct(triedPct ?? 0)}
          </span>
          {neededPct !== null
            ? neededPct > 100
              ? 'needed on the rest, so the target would be out of reach'
              : 'needed on the rest for your target'
            : (triedPct ?? 0) >= target - 1e-9
              ? 'for the course, which reaches your target'
              : 'for the course, below your target'}
        </p>
      </div>
      {Object.keys(tried).length > 0 ? (
        <Button size="sm" variant="ghost" onClick={() => setTried({})}>
          Start over
        </Button>
      ) : null}
    </div>
  );
}
