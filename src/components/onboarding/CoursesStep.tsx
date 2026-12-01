import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import type { Course } from '../../types';
import { mergeIntoCourses, removeAdded } from '../imports/d2lModel';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Banner, Button, Card, Icon } from '../ui';
import { IssueNotes } from './cells';
import { CourseEditor } from './CourseEditor';
import { D2lCourses } from './D2lCourses';
import { D2lSetup } from './D2lSetup';
import { skippedThisSignIn } from '../../lib/connectD2l';
import { withD2lSemester } from './fromD2l';
import { OutlinesPanel } from './OutlinesPanel';
import { ConnectD2lPanel } from './GetStarted';
import { todayIso } from '../../lib/format';
import { plural } from '../imports/rows';
import type { D2lSnapshot } from '../../types';
import { courseIssuesForEditor, issuesAt, issuesWithin, sortBySeverity } from './issues';
import { blankCourse, closeEditing, courseFromDraft, dayLabel, draftFromCourse, formatHHMM, termHint, type CourseDraft } from './model';
import { OutlineList } from './OutlineList';
import { AiPlanNote } from '../plan/PaidOnly';
import { useOutlines } from './outlineQueue';
import { SyllabusImport } from './SyllabusImport';
import type { StepProps } from './types';
import { classDatesLabel } from '../../lib/blockWeek';

function meetingSummary(course: Course): string {
  if (course.classMeetings.length === 0) return 'No class times';
  const dates = course.classMeetings.map(classDatesLabel).find(Boolean);
  const text = course.classMeetings
    .map((m) => `${dayLabel(m.day)} ${formatHHMM(m.start)}${m.recurrence === 'biweekly' ? ' (every 2 weeks)' : ''}`)
    .join(', ');
  return dates ? `${text} (${dates} only)` : text;
}

const focusEditor = () => setTimeout(() => document.getElementById('course-editor')?.querySelector<HTMLElement>('input')?.focus(), 0);

/**
 * Step 2: add courses from their syllabi (several PDFs at once, pasted text, or by hand), each
 * checked in the confirm table first; then, optionally, pull every due date from the D2L calendar.
 */
export function CoursesStep({ draft, update, issues }: StepProps) {
  const { mode, user } = useApp();
  const outlines = useOutlines();
  const [removed, setRemoved] = useState<{ course: Course; index: number } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /** The way the student chose to add their first courses. */
  // Skipped "First, connect D2L" at the start: open on the other ways, not on D2L again.
  const [how, setHow] = useState<'d2l' | 'syllabus' | 'other' | null>(() => (mode === 'signedIn' && skippedThisSignIn(user?.id ?? null) ? 'other' : null));
  /** D2L was read but had no courses for this term. */
  const [noneInD2l, setNoneInD2l] = useState(false);
  const tz = draft.profile.timezone;
  const editing = draft.editing;
  const pending = draft.pending ?? [];
  const editingIndex = editing?.editingId ? draft.courses.findIndex((c) => c.id === editing.editingId) : -1;

  // A syllabus that finished reading opened the table on its own: give it focus if nothing has it.
  const lastKey = useRef(editing?.key ?? null);
  useEffect(() => {
    const key = editing?.key ?? null;
    if (key === lastKey.current) return;
    lastKey.current = key;
    if (key && editing?.source === 'ai' && (document.activeElement === document.body || document.activeElement === null)) focusEditor();
  }, [editing?.key, editing?.source]);

  const setEditing = (next: typeof editing) => update((d) => ({ ...d, editing: next }));

  function startManual() {
    setSaved(null);
    setEditing(blankCourse());
    focusEditor();
  }

  /** The extension read D2L (just connected): every course this term comes straight in. */
  function takeD2l(snapshot: D2lSnapshot) {
    const next = withD2lSemester(draft, snapshot, todayIso(tz));
    if (!next) {
      setNoneInD2l(true);
      return;
    }
    update(() => next);
    const due = next.fromD2l?.due ?? 0;
    setSaved(`D2L is connected. ${plural(next.courses.length, 'course')} and ${plural(due, 'due date')} came in. Weights start at 0: tap Edit on a course to fill them in from its outline.`);
    setRemoved(null);
  }

  /** Courses made from a D2L calendar: each opens no table, since the student ticked them already. */
  function addFromCalendar(drafts: CourseDraft[]) {
    update((d) => {
      const courses = [...d.courses];
      for (const cd of drafts) courses.push(courseFromDraft(cd, courses, tz));
      return { ...d, courses };
    });
    const items = drafts.reduce((n, cd) => n + cd.rows.length, 0);
    setSaved(`Added ${drafts.length} ${drafts.length === 1 ? 'course' : 'courses'} with ${items} due ${items === 1 ? 'date' : 'dates'}. Weights start at 0: tap Edit on a course to fill them in from its outline.`);
    setRemoved(null);
    setHow(null);
  }

  function save() {
    if (!editing) return;
    const others = draft.courses.filter((c) => c.id !== editing.editingId);
    const course = courseFromDraft(editing, others, tz);
    update((d) => {
      const idx = editing.editingId ? d.courses.findIndex((c) => c.id === editing.editingId) : -1;
      const courses = idx >= 0 ? d.courses.map((c, i) => (i === idx ? course : c)) : [...d.courses, course];
      return closeEditing({ ...d, courses });
    });
    outlines.settle(editing.key, `Saved as ${course.code}`);
    const items = `${course.deliverables.length} graded ${course.deliverables.length === 1 ? 'item' : 'items'}`;
    setSaved(`${course.code} is saved with ${items}.${pending.length > 0 ? ' The next syllabus is open below.' : ''}`);
    setRemoved(null);
    if (pending.length > 0) focusEditor();
  }

  function discard() {
    if (!editing) return;
    update(closeEditing);
    outlines.settle(editing.key, 'Discarded');
    if (pending.length > 0) focusEditor();
  }

  function remove(index: number) {
    const course = draft.courses[index];
    update((d) => ({ ...d, courses: d.courses.filter((_, i) => i !== index) }));
    setRemoved({ course, index });
    setSaved(null);
  }

  function undoRemove() {
    if (!removed) return;
    update((d) => {
      const courses = [...d.courses];
      courses.splice(Math.min(removed.index, courses.length), 0, removed.course);
      return { ...d, courses };
    });
    setRemoved(null);
  }

  const editorIssues =
    editing && editingIndex >= 0 && editing.rows.length === draft.courses[editingIndex].deliverables.length
      ? courseIssuesForEditor(issues, editingIndex)
      : [];

  const fromJob = editing ? outlines.jobs.find((j) => j.draftKey === editing.key) : undefined;
  const context = [fromJob ? `From ${fromJob.name}` : null, pending.length > 0 ? `${pending.length} more to check after this one` : null]
    .filter(Boolean)
    .join(' · ');

  const signedIn = mode === 'signedIn' && !!user;
  const empty = draft.courses.length === 0 && !editing && pending.length === 0;
  // Signed in with no courses yet: connect D2L right here, and the courses come in by themselves.
  if (signedIn && empty && how === null) {
    return (
      <div className="space-y-4">
        <IssueNotes issues={sortBySeverity([...issuesAt(issues, 'courses'), ...issuesAt(issues, 'courses.editing')])} />
        {noneInD2l ? (
          <Banner tone="info" title="D2L had no courses for this term">
            Check the term dates in Goals, or add your courses another way below.
          </Banner>
        ) : null}
        <AiPlanNote />
        <section aria-labelledby="courses-connect" className="space-y-4">
          <h3 id="courses-connect" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
            Connect D2L
          </h3>
          <ConnectD2lPanel onSnapshot={takeD2l}>
            <Button variant="secondary" onClick={() => setHow('other')}>
              Add courses another way
            </Button>
          </ConnectD2lPanel>
        </section>
      </div>
    );
  }
  // Before any course exists: one question, three cards. The rest of the step comes after the answer.
  if (draft.courses.length === 0 && !editing && pending.length === 0 && how !== 'syllabus') {
    return (
      <div className="space-y-4">
        <IssueNotes issues={sortBySeverity([...issuesAt(issues, 'courses'), ...issuesAt(issues, 'courses.editing')])} />
        {how === 'd2l' ? (
          <D2lCourses term={draft.term} tz={tz} signedIn={signedIn} scope={user?.id ?? null} have={draft.courses} onAdd={addFromCalendar} onBack={() => setHow(signedIn ? 'other' : null)} />
        ) : (
          <section aria-labelledby="courses-how">
            <h3 id="courses-how" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
              How do you want to add your courses?
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <ChoiceCard
                icon="calendar"
                title={signedIn ? 'D2L calendar link' : 'Set up from D2L'}
                badge={signedIn ? undefined : 'Fastest'}
                description={signedIn ? 'Paste your calendar link. Every course and due date comes in together.' : 'Open your D2L calendar file. Every course and due date comes in together.'}
                onClick={() => setHow('d2l')}
              />
              <ChoiceCard icon="upload" title="Upload syllabi" description="Juggle reads each one and fills in a table for you to check." onClick={() => setHow('syllabus')} />
              <ChoiceCard
                icon="plus"
                title="Add by hand"
                description="Type one course at a time."
                onClick={() => {
                  setHow('syllabus');
                  startManual();
                }}
              />
            </div>
            {signedIn ? (
              <Button variant="ghost" size="sm" className="mt-3" icon={<Icon name="arrow-left" size={16} />} onClick={() => setHow(null)}>
                Back to Connect D2L
              </Button>
            ) : null}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AiPlanNote />
      <IssueNotes issues={sortBySeverity([...issuesAt(issues, 'courses'), ...issuesAt(issues, 'courses.editing')])} />
      {draft.fromD2l ? (
        <OutlinesPanel
          draft={draft}
          update={update}
          onEdit={(c) => {
            setSaved(null);
            setEditing(draftFromCourse(c, tz));
            focusEditor();
          }}
        />
      ) : null}

      <section aria-labelledby="courses-list-title">
        <h3 id="courses-list-title" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
          Saved courses
        </h3>
        <div aria-live="polite">
          {saved ? (
            <Banner tone="success" className="mt-3" onDismiss={() => setSaved(null)}>
              {saved}
            </Banner>
          ) : null}
          {removed ? (
            <Banner
              tone="info"
              className="mt-3"
              action={
                <Button size="sm" variant="secondary" onClick={undoRemove}>
                  Undo
                </Button>
              }
            >
              Removed {removed.course.code}.
            </Banner>
          ) : null}
        </div>
        {draft.courses.length === 0 ? (
          <p className="mt-3 rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
            No courses yet. Add one below from your syllabus or by hand.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {draft.courses.map((c, i) => {
              const courseIssues = sortBySeverity(issuesWithin(issues, `courses[${i}]`));
              const total = Math.round(c.deliverables.reduce((acc, d) => acc + d.weightPct, 0) * 10) / 10;
              const noWeight = c.deliverables.filter((d) => d.weightPct === 0).length;
              const isEditing = editing?.editingId === c.id;
              const color = COURSE_CLASSES[courseColor(c.id, draft.courses)];
              return (
                <Card as="li" key={c.id} className={`border-l-4 p-3! sm:p-4! ${color.stripe}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-ink">
                        <span className={`rounded-md px-2 py-0.5 text-sm font-semibold ${color.chip}`}>{c.code}</span>
                        {c.name ? (
                          <span className="font-normal text-ink-soft">
                            <span className="sr-only">: </span>
                            {c.name}
                          </span>
                        ) : null}
                      </h4>
                      <p className="nums mt-0.5 text-sm text-ink-soft">
                        {c.credits} credits · {c.deliverables.length} graded {c.deliverables.length === 1 ? 'item' : 'items'} · weights{' '}
                        {total}% · aiming for {c.targetBand}
                      </p>
                      <p className="text-sm text-ink-muted">{meetingSummary(c)}</p>
                      {noWeight > 0 && !isEditing ? (
                        <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-soft">
                          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
                          <span>
                            {noWeight === 1 ? '1 item has' : `${noWeight} items have`} no weight yet. Tap Edit to fill in weights from the outline.
                          </span>
                        </p>
                      ) : null}
                    </div>
                    {isEditing ? (
                      <p className="text-sm font-medium text-ink-soft">Editing below</p>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!!editing}
                          aria-label={`Edit ${c.code}`}
                          onClick={() => {
                            setSaved(null);
                            setEditing(draftFromCourse(c, tz));
                          }}
                        >
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Remove ${c.code}`} onClick={() => remove(i)} icon={<Icon name="trash" size={16} />}>
                          Remove
                        </Button>
                      </div>
                    )}
                  </div>
                  <IssueNotes issues={courseIssues} className="mt-3" />
                </Card>
              );
            })}
          </ul>
        )}
      </section>

      {outlines.jobs.length > 1 ? <OutlineList queue={outlines} editingKey={editing?.key ?? null} waitingKeys={pending.map((p) => p.key)} /> : null}

      <section id="course-editor" aria-label={editing ? 'Course details' : 'Add a course'}>
        {editing ? (
          <CourseEditor
            key={editing.key}
            course={editing}
            issues={editorIssues}
            context={context || undefined}
            onChange={(next) => setEditing(next)}
            onSave={save}
            onDiscard={discard}
          />
        ) : (
          <Card
            title={draft.courses.length ? 'Add another course' : 'Add a course'}
            headingLevel={3}
            description="Upload your syllabi, several at once if you like, or paste one. Juggle fills in the table for you to check."
          >
            <SyllabusImport termHint={termHint(draft.term, tz)} queue={outlines} onManual={startManual} />
          </Card>
        )}
      </section>

      {draft.courses.length > 0 ? (
        <D2lSetup
          courses={draft.courses}
          tz={tz}
          signedIn={signedIn}
          locked={!!editing}
          onAdd={(rows) => {
            const merged = mergeIntoCourses(draft.courses, rows, tz);
            update((d) => ({ ...d, courses: merged.courses }));
            setSaved(null);
            setRemoved(null);
            return merged.added;
          }}
          onUndo={(added) => update((d) => ({ ...d, courses: removeAdded(d.courses, added) }))}
        />
      ) : null}
    </div>
  );
}
