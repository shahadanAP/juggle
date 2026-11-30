import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate, nowIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { Course, Deliverable, PlannerInput } from '../../types';
import { findOutline, mergeOutline, outlineItems, type OutlineItem } from '../onboarding/outlines';
import { readOutline } from '../onboarding/useOutlineReader';
import { Banner, Button, Card, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { matchCourse } from './lessonsModel';
import type { PlanChange } from './planChange';
import { plural } from './rows';
import { useD2lExtension } from './useD2lExtension';

interface Checked {
  courseId: string;
  code: string;
  items: OutlineItem[];
  added: Deliverable[];
  weighted: number;
  /** Why this outline couldn't be read. */
  problem?: string;
}

/** The plan with what the outlines add: the ticked items (past ones already done) and missing weights. */
export function withRechecked(input: PlannerInput, checked: Checked[], leaveOut: ReadonlySet<string>, now: string): PlannerInput {
  const tz = tzOf(input);
  const limit = Date.parse(now);
  return {
    ...input,
    courses: input.courses.map((c): Course => {
      const read = checked.find((x) => x.courseId === c.id);
      if (!read || read.items.length === 0) return c;
      const merged = mergeOutline(c, read.items, tz);
      const added = new Set(merged.added.map((d) => d.id));
      return {
        ...merged.course,
        deliverables: merged.course.deliverables
          .filter((d) => !added.has(d.id) || !leaveOut.has(d.id))
          .map((d) => (added.has(d.id) && d.due && Date.parse(d.due) < limit ? { ...d, status: 'done' as const } : d)),
      };
    }),
  };
}

/**
 * For a plan that already exists: reads each course's outline in D2L again and lists graded items the
 * plan doesn't have. The student ticks what to add. Shown only with the extension.
 */
export function RecheckOutlines({ input, hint, locked, onApply }: { input: PlannerInput; hint: string; locked: boolean; onApply: (next: PlannerInput) => PlanChange | null }) {
  const { ext } = useD2lExtension();
  const tz = tzOf(input);
  const [reading, setReading] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked[] | null>(null);
  const [leaveOut, setLeaveOut] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const snapshot = ext.kind === 'there' ? ext.status.snapshot : null;
  const todo = useMemo(
    () =>
      (snapshot?.courses ?? []).flatMap((c) => {
        const course = matchCourse(c, input.courses);
        return course && findOutline(snapshot?.files, c.orgUnitId) ? [{ course, orgUnitId: c.orgUnitId }] : [];
      }),
    [snapshot, input.courses],
  );
  if (!snapshot || todo.length === 0) return null;

  async function check() {
    if (!snapshot) return;
    setSaved(null);
    setChecked(null);
    setLeaveOut(new Set());
    const out: Checked[] = [];
    for (const { course, orgUnitId } of todo) {
      if (!live.current) return;
      setReading(course.code);
      const state = await readOutline(snapshot, { orgUnitId, sections: [] }, hint);
      const base = { courseId: course.id, code: course.code };
      if (state.status !== 'read' || !state.extracted) {
        out.push({ ...base, items: [], added: [], weighted: 0, problem: state.reason ?? "Juggle couldn't read it." });
        continue;
      }
      const items = outlineItems(state.extracted);
      const merged = mergeOutline(course, items, tz);
      out.push({ ...base, items, added: merged.added, weighted: merged.weighted });
    }
    if (!live.current) return;
    void track('outlines_rechecked', { courses: out.length, found: out.reduce((n, c) => n + c.added.length, 0) });
    setReading(null);
    setChecked(out);
  }

  const found = checked?.reduce((n, c) => n + c.added.length, 0) ?? 0;
  const weighted = checked?.reduce((n, c) => n + c.weighted, 0) ?? 0;
  const adding = checked?.flatMap((c) => c.added).filter((d) => !leaveOut.has(d.id)).length ?? 0;

  function save() {
    if (!checked || !onApply(withRechecked(input, checked, leaveOut, nowIso()))) return;
    setSaved([adding > 0 ? `${plural(adding, 'item')} added` : null, weighted > 0 ? `${plural(weighted, 'weight')} filled in` : null].filter(Boolean).join(', '));
    setChecked(null);
  }

  return (
    <Card title="Check your outlines again" description="Juggle reads each course outline in D2L again and shows any quiz, test or deadline your plan is missing.">
      {saved ? <Banner tone="success" className="mb-3">{saved}. Your plan is updated.</Banner> : null}
      {!checked ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => void check()} loading={!!reading} loadingText={reading ? `Reading ${reading}…` : undefined} icon={<Icon name="refresh" size={16} />}>
            Check {plural(todo.length, 'outline')}
          </Button>
          {reading ? <p role="status" className="text-sm text-ink-soft">About 20 seconds each. Keep this page open.</p> : null}
        </div>
      ) : (
        <div className="space-y-3">
          {found === 0 && weighted === 0 ? <p role="status" className="text-sm text-ink">Nothing missing: your plan has everything these outlines list.</p> : null}
          {checked.map((c) =>
            c.added.length > 0 || c.weighted > 0 || c.problem ? (
              <section key={c.courseId} aria-label={`Found for ${c.code}`}>
                <h3 className="text-sm font-bold text-ink">{c.code}</h3>
                {c.problem ? <p className="text-sm text-ink-soft">{c.problem}</p> : null}
                <ul className="divide-y divide-line">
                  {c.added.map((d) => (
                    <li key={d.id}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                        <input
                          type="checkbox"
                          className="size-5 shrink-0 accent-brand-700"
                          checked={!leaveOut.has(d.id)}
                          onChange={(e) => {
                            const yes = e.target.checked;
                            setLeaveOut((all) => {
                              const next = new Set(all);
                              if (yes) next.delete(d.id);
                              else next.add(d.id);
                              return next;
                            });
                          }}
                        />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="font-semibold text-ink">{d.title}</span>
                          <span className="nums text-ink-soft">
                            {' '}
                            · {d.due ? formatDate(d.due, tz) : 'no date yet'}
                            {d.weightPct > 0 ? ` · ${Math.round(d.weightPct * 10) / 10}%` : ''}
                            {d.due && Date.parse(d.due) < Date.now() ? ' · already past, added as done' : ''}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                {c.weighted > 0 ? <p className="text-sm text-ink-soft">{plural(c.weighted, 'missing weight')} will be filled in.</p> : null}
              </section>
            ) : null,
          )}
          {locked ? <p className="text-sm text-ink-soft">Review the change waiting on This week first.</p> : null}
          <div className="flex flex-wrap gap-2">
            {found > 0 || weighted > 0 ? (
              <Button size="sm" disabled={locked || (adding === 0 && weighted === 0)} onClick={save} icon={<Icon name="check" size={16} />}>
                {adding > 0 ? `Add ${plural(adding, 'item')}` : 'Fill in weights'}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setChecked(null)}>
              {found > 0 || weighted > 0 ? 'Not now' : 'Close'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
