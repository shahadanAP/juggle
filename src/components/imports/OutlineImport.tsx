import { useState } from 'react';
import { formatHours } from '../../lib/format';
import { track } from '../../lib/store';
import type { UserState } from '../../types';
import { CourseEditor } from '../onboarding/CourseEditor';
import { blankCourse, courseFromDraft, draftFromExtraction, newKey, termHint, type CourseDraft } from '../onboarding/model';
import { mergeOutline } from '../onboarding/outlines';
import { OutlineList } from '../onboarding/OutlineList';
import { useOutlineQueue } from '../onboarding/outlineQueue';
import { SyllabusImport } from '../onboarding/SyllabusImport';
import { Banner, Card } from '../ui';
import { tzOf } from '../week/weekModel';
import { AddedPanel, ImportHeader, PendingChangeBanner } from './ImportParts';
import { RecheckOutlines } from './RecheckOutlines';
import { taskHours } from './planChange';
import { plural } from './rows';
import { usePlanChange } from './usePlanChange';

const codeKey = (code: string) => code.replace(/[^a-z0-9]/gi, '').toUpperCase();

interface Tables {
  /** The course open in the confirm table. */
  editing: CourseDraft | null;
  /** Read syllabi waiting their turn in the table. */
  pending: CourseDraft[];
}

/**
 * `/import/syllabus`: upload a course outline (or several) for a plan that already exists. The same
 * reader and confirm table as setup; each course is added to the plan only after the student saves it.
 */
export function OutlineImport({ state }: { state: UserState }) {
  const { input } = state;
  const tz = tzOf(input);
  const plan = usePlanChange();
  const [tables, setTables] = useState<Tables>({ editing: null, pending: [] });
  const [saved, setSaved] = useState<string[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);
  const { editing, pending } = tables;

  const outlines = useOutlineQueue((x) => {
    const key = newKey('course');
    const cd: CourseDraft = { ...draftFromExtraction(x, tz), key };
    setTables((t) => (t.editing ? { ...t, pending: [...t.pending, cd] } : { ...t, editing: cd }));
    return key;
  });

  const next = () => setTables((t) => ({ editing: t.pending[0] ?? null, pending: t.pending.slice(1) }));

  function save() {
    if (!editing) return;
    // A course the plan already has takes the outline's new items and weights; it isn't added twice.
    const same = input.courses.find((c) => codeKey(c.code) === codeKey(editing.code));
    const fresh = courseFromDraft(editing, input.courses, tz);
    const items = fresh.deliverables.map((d) => ({ title: d.title, type: d.type, due: d.due, tba: d.status === 'TBA', weightPct: d.weightPct }));
    const course = same ? { ...mergeOutline(same, items, tz).course, classMeetings: same.classMeetings.length > 0 ? same.classMeetings : fresh.classMeetings } : fresh;
    const change = plan.apply({ ...input, courses: same ? input.courses.map((c) => (c.id === same.id ? course : c)) : [...input.courses, course] });
    if (!change) return;
    outlines.settle(editing.key, `Saved as ${course.code}`);
    setSaved((s) => (s.includes(course.code) ? s : [...s, course.code]));
    setLastId(course.id);
    void track('deliverables_added', { count: course.deliverables.length, source: 'syllabus' });
    next();
  }

  function discard() {
    if (!editing) return;
    outlines.settle(editing.key, 'Discarded');
    next();
  }

  const header = <ImportHeader title="Course outline" icon="upload" lead="Upload a syllabus PDF and confirm the deadlines Juggle finds. Nothing is added until you save it." />;
  const term = termHint({ start: input.semesterStart, end: input.semesterEnd, breakWeeks: input.breakWeeks }, tz);

  // Everything read has been saved or set aside: show what changed, with Undo for the last one.
  if (plan.applied && saved.length > 0 && !editing && pending.length === 0 && !outlines.busy) {
    const course = plan.applied.after.input.courses.find((c) => c.id === lastId);
    const hours = course ? taskHours(plan.applied.after.schedule, course.deliverables.map((d) => `prep:${d.id}`)) : null;
    return (
      <div className="space-y-5">
        {header}
        <AddedPanel
          title={saved.length === 1 ? `${saved[0]} added` : `${plural(saved.length, 'course')} added`}
          change={plan.applied}
          canUndo={plan.canUndo}
          summary={
            course && hours ? (
              <p className="nums">
                {course.code} has {plural(course.deliverables.length, 'graded item')}.{' '}
                {hours.planned > 0 ? `${formatHours(hours.planned)} of prep planned.` : 'No prep time is planned for it yet.'}
                {hours.unplaced > 0 ? ` ${formatHours(hours.unplaced)} couldn't be placed. See the options on This week.` : ''}
              </p>
            ) : null
          }
          onUndo={() => {
            plan.undo();
            setSaved((s) => s.slice(0, -1));
          }}
          againLabel="Add another outline"
          onAgain={() => {
            plan.reset();
            setSaved([]);
            outlines.clear();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      {plan.error ? <Banner tone="error">{plan.error}</Banner> : null}
      {saved.length > 0 ? <Banner tone="success">Saved {saved.join(', ')} to your plan.</Banner> : null}
      {outlines.jobs.length > 1 ? <OutlineList queue={outlines} editingKey={editing?.key ?? null} waitingKeys={pending.map((p) => p.key)} /> : null}
      <section id="course-editor" aria-label={editing ? 'Course details' : 'Add a course'}>
        {editing ? (
          <CourseEditor
            key={editing.key}
            course={editing}
            context={pending.length > 0 ? `${pending.length} more to check after this one` : undefined}
            onChange={(cd) => setTables((t) => ({ ...t, editing: cd }))}
            onSave={save}
            onDiscard={discard}
          />
        ) : (
          <div className="space-y-5">
          <RecheckOutlines
            input={input}
            hint={term}
            locked={!!state.lastRebalance}
            canUndo={plan.canUndo}
            onApply={plan.apply}
            onUndo={plan.undo}
          />
          <Card>
            <SyllabusImport termHint={term} queue={outlines} onManual={() => setTables((t) => ({ ...t, editing: blankCourse() }))} />
          </Card>
          </div>
        )}
      </section>
    </div>
  );
}
