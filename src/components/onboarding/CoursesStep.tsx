import { useState } from 'react';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import type { Course } from '../../types';
import { Banner, Button, Card, Icon } from '../ui';
import { IssueNotes } from './cells';
import { CourseEditor } from './CourseEditor';
import { courseIssuesForEditor, issuesAt, issuesWithin, sortBySeverity } from './issues';
import { blankCourse, courseFromDraft, dayLabel, draftFromCourse, draftFromExtraction, formatHHMM, termHint } from './model';
import { SyllabusImport } from './SyllabusImport';
import type { StepProps } from './types';

function meetingSummary(course: Course): string {
  if (course.classMeetings.length === 0) return 'No class times';
  return course.classMeetings
    .map((m) => `${dayLabel(m.day)} ${formatHHMM(m.start)}${m.recurrence === 'biweekly' ? ' (every 2 weeks)' : ''}`)
    .join(', ');
}

/** Step 2: add courses from a syllabus (PDF or text) or by hand; each is checked in the confirm table first. */
export function CoursesStep({ draft, update, issues }: StepProps) {
  const [removed, setRemoved] = useState<{ course: Course; index: number } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const tz = draft.profile.timezone;
  const editing = draft.editing;
  const editingIndex = editing?.editingId ? draft.courses.findIndex((c) => c.id === editing.editingId) : -1;

  const setEditing = (next: typeof editing) => update((d) => ({ ...d, editing: next }));

  function startManual() {
    setSaved(null);
    setEditing(blankCourse());
    setTimeout(() => document.getElementById('course-editor')?.querySelector<HTMLElement>('input')?.focus(), 0);
  }

  function save() {
    if (!editing) return;
    const others = draft.courses.filter((c) => c.id !== editing.editingId);
    const course = courseFromDraft(editing, others, tz);
    update((d) => {
      const idx = editing.editingId ? d.courses.findIndex((c) => c.id === editing.editingId) : -1;
      const courses = idx >= 0 ? d.courses.map((c, i) => (i === idx ? course : c)) : [...d.courses, course];
      return { ...d, courses, editing: null };
    });
    setSaved(`${course.code} is saved with ${course.deliverables.length} graded ${course.deliverables.length === 1 ? 'item' : 'items'}.`);
    setRemoved(null);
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

  return (
    <div className="space-y-6">
      <IssueNotes issues={sortBySeverity([...issuesAt(issues, 'courses'), ...issuesAt(issues, 'courses.editing')])} />

      <section aria-labelledby="courses-list-title">
        <h3 id="courses-list-title" className="text-lg leading-snug font-semibold text-ink">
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

      <section id="course-editor" aria-label={editing ? 'Course details' : 'Add a course'}>
        {editing ? (
          <CourseEditor
            key={editing.key}
            course={editing}
            issues={editorIssues}
            onChange={(next) => setEditing(next)}
            onSave={save}
            onDiscard={() => setEditing(null)}
          />
        ) : (
          <Card
            title={draft.courses.length ? 'Add another course' : 'Add a course'}
            headingLevel={3}
            description="Upload the syllabus or paste it, and Juggle fills in the table for you to check. Or type it in yourself."
          >
            <SyllabusImport
              termHint={termHint(draft.term, tz)}
              onExtracted={(x) => {
                setSaved(null);
                setEditing(draftFromExtraction(x, tz));
              }}
              onManual={startManual}
            />
          </Card>
        )}
      </section>
    </div>
  );
}
