import { useRef, useState, type ReactNode } from 'react';
import { classDatesLabel } from '../../lib/blockWeek';
import type { Weekday } from '../../types';
import { Banner, Button, Card, Icon } from '../ui';
import { CellInput, CellSelect, CheckRow, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, sortBySeverity, splitIssues, type Issue } from './issues';
import {
  DELIVERABLE_TYPES,
  WEEKDAYS,
  blankMeeting,
  blankRow,
  courseDraftErrors,
  isLowConfidence,
  weightsTotal,
  type CourseDraft,
  type DeliverableRow,
  type MeetingRow,
} from './model';

const ROW_FIELDS = ['title', 'type', 'dueDate', 'dueTime', 'weightPct', 'sharePct'];
const ROW_GRID =
  'lg:grid-cols-[minmax(0,1fr)_10rem_10.25rem_8.75rem_4.5rem_4.5rem_2.75rem]';
const MEETING_GRID = 'lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_2.75rem]';

const DIFFICULTY = [
  { value: 'easy', label: 'Easy' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Hard' },
];
const BANDS = [
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'C', label: 'C' },
];

/**
 * The editable confirm table for one course (from the syllabus reader or typed by hand).
 * Rows the reader wasn't sure about are marked "Check" with a tinted background.
 * Nothing reaches the plan until the student taps Confirm & save.
 */
export function CourseEditor({
  course,
  onChange,
  onSave,
  onDiscard,
  issues = [],
  context,
}: {
  course: CourseDraft;
  onChange: (next: CourseDraft) => void;
  onSave: () => void;
  onDiscard: () => void;
  /** validateInput issues for this course, already renamed to the table's fields (see courseIssuesForEditor). */
  issues?: Issue[];
  /** A line above the table, e.g. which file this came from and how many more are waiting. */
  context?: ReactNode;
}) {
  const [attempted, setAttempted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const errors = attempted ? courseDraftErrors(course) : {};
  const errorIssues: Issue[] = Object.entries(errors).map(([field, message]) => ({ field, severity: 'error', message }));
  const all = sortBySeverity([...errorIssues, ...issues]);
  const at = (field: string) => splitIssues(issuesAt(all, field));
  const total = weightsTotal(course.rows);
  const checkCount = course.rows.filter(isLowConfidence).length;
  // D2L due dates arrive without weights; the outline has them.
  const noWeight = course.rows.filter((r) => r.weightPct.trim() !== '' && Number(r.weightPct) === 0).length;

  const set = (patch: Partial<CourseDraft>) => onChange({ ...course, ...patch });
  const setRow = (i: number, patch: Partial<DeliverableRow>) =>
    set({ rows: course.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setMeeting = (i: number, patch: Partial<MeetingRow>) =>
    set({ meetings: course.meetings.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  function save() {
    setAttempted(true);
    const found = courseDraftErrors(course);
    if (Object.keys(found).length > 0) {
      setTimeout(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    onSave();
  }

  const code = at('code');
  const credits = at('credits');
  const errorCount = Object.keys(errors).length;
  const title = course.editingId ? `Edit ${course.code || 'course'}` : course.source === 'ai' ? 'Check what Juggle read' : 'Add a course';

  return (
    <div ref={root}>
      <Card
        title={title}
        headingLevel={3}
        description={
          course.source === 'ai'
            ? 'Compare each row with your syllabus and fix anything that looks off. Nothing is saved until you confirm.'
            : 'Copy the graded items from your syllabus. Nothing is saved until you confirm.'
        }
      >
        <div className="space-y-6">
          {context ? <p className="-mt-1 text-sm font-medium break-words text-brand-800">{context}</p> : null}
          {course.warnings.length > 0 ? (
            <Banner tone="warning" title="Notes from the syllabus reader">
              <ul className="list-disc space-y-0.5 pl-4">
                {course.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Banner>
          ) : null}
          <IssueNotes issues={issuesAt(all, 'course')} />

          {/* Course basics */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,0.7fr)]">
            <CellInput label="Course code" value={course.code} placeholder="FNCE 341" onChange={(e) => set({ code: e.target.value })} error={code.error} notes={code.notes} />
            <CellInput
              label="Course name"
              value={course.name}
              placeholder="Corporate Finance"
              onChange={(e) => set({ name: e.target.value })}
              notes={issuesAt(all, 'name')}
            />
            <CellInput
              label="Credits"
              type="number"
              inputMode="decimal"
              min={0.5}
              max={12}
              step={0.5}
              value={course.credits}
              onChange={(e) => set({ credits: e.target.value })}
              error={credits.error}
              notes={credits.notes}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <CellSelect
              label="How hard is it for you?"
              value={course.difficulty}
              options={DIFFICULTY}
              onChange={(v) => set({ difficulty: v as CourseDraft['difficulty'] })}
            />
            <CellSelect
              label="Grade you're aiming for"
              value={course.targetBand}
              options={BANDS}
              onChange={(v) => set({ targetBand: v as CourseDraft['targetBand'] })}
            />
          </div>
          <p className="-mt-3 text-sm text-ink-muted">Harder courses and higher targets get more prep time.</p>

          {/* Class meetings */}
          <section aria-label="Class times">
            <h4 className="text-sm font-semibold text-ink">Class times</h4>
            <p className="mt-1 text-sm text-ink-muted">Lectures, labs and tutorials. Juggle never plans over them.</p>
            {course.meetings.length > 0 ? (
              <div aria-hidden="true" className={`mt-3 hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${MEETING_GRID}`}>
                <span>Day</span>
                <span>Starts</span>
                <span>Ends</span>
                <span>Repeats</span>
                <span />
              </div>
            ) : null}
            <ul className="mt-2 space-y-2">
              {course.meetings.map((m, i) => {
                const start = at(`meetings[${i}].start`);
                const end = at(`meetings[${i}].end`);
                return (
                  <li key={m.key} className={`grid grid-cols-2 gap-3 rounded-control border border-line bg-paper p-3 lg:items-start ${MEETING_GRID}`}>
                    <CellSelect compact className="col-span-2 lg:col-span-1" label="Day" value={m.day} options={WEEKDAYS.map((d) => ({ value: d.value, label: d.label }))} onChange={(v) => setMeeting(i, { day: v as Weekday })} />
                    <CellInput compact label="Starts" type="time" value={m.start} onChange={(e) => setMeeting(i, { start: e.target.value })} error={start.error} notes={start.notes} />
                    <CellInput compact label="Ends" type="time" value={m.end} onChange={(e) => setMeeting(i, { end: e.target.value })} error={end.error} notes={end.notes} />
                    <CellSelect
                      compact
                      className="col-span-2 lg:col-span-1"
                      label="Repeats"
                      value={m.recurrence}
                      options={[
                        { value: 'weekly', label: 'Every week' },
                        { value: 'biweekly', label: 'Every 2 weeks' },
                      ]}
                      onChange={(v) => setMeeting(i, { recurrence: v as MeetingRow['recurrence'] })}
                    />
                    <div className="col-span-2 flex justify-end lg:col-span-1">
                      <IconButton label={`Remove class time ${i + 1}`} tone="danger" onClick={() => set({ meetings: course.meetings.filter((_, j) => j !== i) })}>
                        <Icon name="trash" size={18} />
                      </IconButton>
                    </div>
                    {/* A short course meets only on these dates, so two rows for the same weekday aren't a double. */}
                    {classDatesLabel(m) ? <p className="nums col-span-full text-xs font-semibold text-ink-soft">Only {classDatesLabel(m)}</p> : null}
                    <IssueNotes className="col-span-full" issues={issuesWithin(all, `meetings[${i}]`, [`meetings[${i}].start`, `meetings[${i}].end`])} />
                  </li>
                );
              })}
            </ul>
            <Button variant="ghost" size="sm" className="mt-2" icon={<Icon name="plus" size={16} />} onClick={() => set({ meetings: [...course.meetings, blankMeeting()] })}>
              Add a class time
            </Button>
          </section>

          {/* Graded items */}
          <section aria-label="Graded items">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-ink">Graded items</h4>
                <p className="mt-1 text-sm text-ink-muted">Every quiz, assignment, project and exam, with its weight.</p>
              </div>
              <WeightsTotal total={total} />
            </div>
            {checkCount > 0 ? (
              <p className="mt-2 text-sm text-ink-soft">
                {checkCount === 1 ? '1 row is' : `${checkCount} rows are`} marked <span className="font-semibold text-tight">Check</span>. Juggle
                wasn&apos;t sure about them.
              </p>
            ) : null}
            {noWeight > 0 ? (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-soft">
                <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
                <span>
                  {noWeight === 1 ? '1 item is' : `${noWeight} items are`} at 0%. Copy the weight from the course outline, or leave 0 if it isn&apos;t graded.
                </span>
              </p>
            ) : null}
            <IssueNotes className="mt-2" issues={issuesAt(all, 'rows')} />

            {course.rows.length > 0 ? (
              <div aria-hidden="true" className={`mt-3 hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${ROW_GRID}`}>
                <span>Item</span>
                <span>Type</span>
                <span>Due date</span>
                <span>Time</span>
                <span>TBA</span>
                <span>Weight %</span>
                <span />
              </div>
            ) : null}
            <ul className="mt-2 space-y-2">
              {course.rows.map((r, i) => {
                const low = isLowConfidence(r);
                const p = `rows[${i}]`;
                const t = at(`${p}.title`);
                const due = at(`${p}.dueDate`);
                const time = at(`${p}.dueTime`);
                const weight = at(`${p}.weightPct`);
                const share = at(`${p}.sharePct`);
                const rest = issuesWithin(all, p, ROW_FIELDS.map((f) => `${p}.${f}`));
                const label = r.title.trim() || `item ${i + 1}`;
                return (
                  <li
                    key={r.key}
                    data-row=""
                    data-check={low || undefined}
                    className={`rounded-control border p-3 ${low ? 'border-tight-line border-l-4 border-l-tight bg-tight-bg/70' : 'border-line bg-paper'}`}
                  >
                    {low ? (
                      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                        <p className="flex items-start gap-1.5 text-sm text-ink">
                          <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
                          <span>
                            <span className="font-semibold text-tight">Check</span>{' '}
                            <span className="text-ink-soft">
                              Juggle wasn&apos;t sure it read this row right ({Math.round((r.confidence ?? 0) * 100)}% sure). Compare it with the syllabus.
                            </span>
                          </span>
                        </p>
                        <Button size="sm" variant="secondary" onClick={() => setRow(i, { confidence: null })} aria-label={`${label} looks right`}>
                          Looks right
                        </Button>
                      </div>
                    ) : null}
                    <div className={`grid grid-cols-2 gap-3 lg:items-start ${ROW_GRID}`}>
                      <CellInput compact className="col-span-2 lg:col-span-1" label="Item" value={r.title} placeholder="Midterm 1" onChange={(e) => setRow(i, { title: e.target.value })} error={t.error} notes={t.notes} />
                      <CellSelect compact className="col-span-2 sm:col-span-1" label="Type" value={r.type} options={DELIVERABLE_TYPES} onChange={(v) => setRow(i, { type: v as DeliverableRow['type'] })} notes={issuesAt(all, `${p}.type`)} />
                      <CellInput
                        compact
                        label="Due date"
                        type="date"
                        value={r.dueDate}
                        disabled={r.tba}
                        onChange={(e) => setRow(i, { dueDate: e.target.value })}
                        error={due.error}
                        notes={due.notes}
                      />
                      <CellInput compact label="Time" type="time" value={r.dueTime} disabled={r.tba} onChange={(e) => setRow(i, { dueTime: e.target.value })} error={time.error} notes={time.notes} />
                      <div>
                        <span className="mb-1.5 block text-sm font-medium text-ink lg:sr-only" aria-hidden="true">
                          No date yet
                        </span>
                        <CheckRow
                          label={
                            <span className="font-normal">
                              TBA<span className="sr-only"> (date not announced yet)</span>
                            </span>
                          } checked={r.tba} onChange={(tba) => setRow(i, { tba })} />
                      </div>
                      <CellInput
                        compact
                        label="Weight %"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        step="any"
                        value={r.weightPct}
                        onChange={(e) => setRow(i, { weightPct: e.target.value })}
                        error={weight.error}
                        notes={weight.notes}
                      />
                      <div className="col-span-2 flex justify-end lg:col-span-1">
                        <IconButton label={`Remove ${label}`} tone="danger" onClick={() => set({ rows: course.rows.filter((_, j) => j !== i) })}>
                          <Icon name="trash" size={18} />
                        </IconButton>
                      </div>
                      {r.type === 'project' ? (
                        <CellInput
                          className="col-span-2 lg:col-span-2"
                          label="Your share of the work % (group projects)"
                          type="number"
                          inputMode="decimal"
                          min={1}
                          max={100}
                          placeholder="100"
                          value={r.sharePct}
                          onChange={(e) => setRow(i, { sharePct: e.target.value })}
                          error={share.error}
                          notes={share.notes}
                        />
                      ) : null}
                      <IssueNotes className="col-span-full" issues={rest} />
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button variant="ghost" size="sm" className="mt-2" icon={<Icon name="plus" size={16} />} onClick={() => set({ rows: [...course.rows, blankRow()] })}>
              Add a graded item
            </Button>
          </section>

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={save} icon={<Icon name="check" size={18} />}>
              Confirm &amp; save
            </Button>
            <Button variant="ghost" onClick={onDiscard}>
              {course.editingId ? 'Cancel changes' : 'Discard'}
            </Button>
            {errorCount > 0 ? (
              <p className="text-sm font-medium text-over" role="alert">
                {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} a fix before saving.
              </p>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}

/** "Weights add up to 85%", with an icon and a word when it isn't 100%. */
export function WeightsTotal({ total }: { total: number }) {
  const ok = Math.abs(total - 100) < 0.05;
  return (
    <p className={`nums flex flex-wrap items-center gap-x-1.5 text-sm font-medium ${ok ? 'text-ok' : 'text-tight'}`} role="status">
      <Icon name={ok ? 'check-circle' : 'alert'} size={16} />
      <span className="whitespace-nowrap text-ink">Weights add up to {total}%</span>
      {ok ? null : <span className="font-normal text-ink-soft">Check: most courses add up to 100%.</span>}
    </p>
  );
}
