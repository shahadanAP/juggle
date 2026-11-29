import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import { formatDate, formatHours } from '../../lib/format';
import { track } from '../../lib/store';
import type { Deliverable, UserState } from '../../types';
import { CellInput, CellSelect, CheckRow, IconButton } from '../onboarding/cells';
import { WeightsTotal } from '../onboarding/CourseEditor';
import { DELIVERABLE_TYPES } from '../onboarding/model';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { blankD2lRow, d2lErrors, mergeRows, needsWeight, weightTotals, type D2lRead, type D2lRow } from './d2lModel';
import { D2lSource } from './D2lSource';
import { AddedPanel, CheckStrip, FormError, ImportHeader, PendingChangeBanner } from './ImportParts';
import { taskHours } from './planChange';
import { focusFirstInvalid, plural, rowSurface } from './rows';
import { usePlanChange } from './usePlanChange';

const MANUAL = 'You can open the calendar file instead, or type the items in.';
const GRID =
  'lg:gap-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1.45fr)_minmax(0,1.25fr)_minmax(0,0.7fr)_2.75rem]';

type Table = D2lRead & { source: 'feed' | 'file' | 'extension' | 'manual' };

/** `/import/d2l`: paste the D2L calendar feed → check the table → graded items merged into courses. */
export function D2lImport({ state }: { state: UserState }) {
  const { mode, user } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const plan = usePlanChange();
  const [table, setTable] = useState<Table | null>(null);
  const [added, setAdded] = useState<Deliverable[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const stage = plan.applied ? 'added' : table ? 'confirm' : 'source';
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    if (stage !== 'added') stageRef.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [stage]);

  const header = <ImportHeader title="D2L calendar" icon="calendar" lead="Bring in due dates from D2L. You check every item, and fill in its weight, before anything is saved." />;

  if (input.courses.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <EmptyState
          title="No courses yet"
          description="Juggle matches D2L events to your courses by course code. Add your courses first."
          action={<ButtonLink to="/start">Add courses</ButtonLink>}
        />
      </div>
    );
  }

  function openTable(source: Table['source'], next: D2lRead) {
    setNotice(null);
    setTable({ ...next, source });
  }

  function typeIn() {
    openTable('manual', { rows: [blankD2lRow(input.courses[0].id)], unmatched: [], total: 0 });
  }

  function confirm(rows: D2lRow[]) {
    const merged = mergeRows(input, rows, tz);
    const change = plan.apply(merged.input);
    if (!change) return;
    setAdded(merged.added);
    void track('deliverables_added', { count: merged.added.length, source: table?.source ?? 'feed' });
  }

  if (plan.applied && table) {
    const hours = taskHours(plan.applied.after.schedule, added.map((d) => `prep:${d.id}`));
    const courseCount = new Set(added.map((d) => d.courseId)).size;
    return (
      <div className="space-y-5">
        {header}
        <AddedPanel
          title={`${plural(added.length, 'graded item')} added`}
          change={plan.applied}
          canUndo={plan.canUndo}
          summary={
            <p className="nums">
              In {plural(courseCount, 'course')}.{' '}
              {hours.planned > 0 ? `${formatHours(hours.planned)} of prep planned.` : 'No prep time is planned for them yet.'}
              {hours.unplaced > 0 ? ` ${formatHours(hours.unplaced)} couldn't be placed. See the options on This week.` : ''}
            </p>
          }
          onUndo={() => {
            plan.undo();
            setNotice('Removed, and your plan is back to how it was. The table is still here if you need it.');
          }}
          againLabel="Import again"
          onAgain={() => {
            plan.reset();
            setTable(null);
          }}
        />
      </div>
    );
  }

  if (table) {
    return (
      <div className="space-y-5">
        {header}
        <PendingChangeBanner />
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
          <D2lConfirm
            table={table}
            state={state}
            error={plan.error}
            onRows={(rows) => setTable({ ...table, rows })}
            onConfirm={() => confirm(table.rows)}
            onBack={() => {
              setTable(null);
              setNotice(null);
              plan.reset();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
        <Card>
          <D2lSource
            courses={input.courses}
            tz={tz}
            linkAvailable
            signedIn={mode === 'signedIn'}
            rememberScope={mode === 'signedIn' ? (user?.id ?? null) : null}
            howTo={
              <>
                <p className="font-medium text-ink">Where to find the link</p>
                <p className="mt-1">In D2L, open Calendar, then Settings, and turn on calendar feeds. Choose Subscribe, pick All Calendars, and copy the link.</p>
              </>
            }
            manual={MANUAL}
            typeIn={{ label: 'Type items in instead', failureLabel: 'Type items in', onClick: typeIn }}
            fileLabel="Or open a calendar file"
            fileHint="A .ics file you downloaded from D2L. It's read on this device."
            onRead={openTable}
          />
        </Card>
      </div>
    </div>
  );
}

/** The editable confirm table for calendar items. */
function D2lConfirm({
  table,
  state,
  error,
  onRows,
  onConfirm,
  onBack,
}: {
  table: Table;
  state: UserState;
  error: string | null;
  onRows: (rows: D2lRow[]) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const { courses } = state.input;
  const [attempted, setAttempted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { rows } = table;
  const errors = attempted ? d2lErrors(rows, courses) : {};
  const errorCount = Object.keys(errors).length;
  const included = rows.filter((r) => r.include).length;
  const noWeight = rows.filter(needsWeight).length;
  const courseOptions = courses.map((c) => ({ value: c.id, label: c.code }));
  const setRow = (key: string, patch: Partial<D2lRow>) => onRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function confirm() {
    setAttempted(true);
    if (Object.keys(d2lErrors(rows, courses)).length > 0) focusFirstInvalid(root.current);
    else onConfirm();
  }

  return (
    <div ref={root}>
      <Card
        title={table.source === 'manual' ? 'Type in graded items' : 'Check what came from D2L'}
        description="Tick what belongs in your plan and fill in the weights. Nothing is saved until you confirm."
      >
        <div className="space-y-4">
          {table.source !== 'manual' ? (
            <Banner tone="info" title={`${table.total - table.unmatched.length} of ${plural(table.total, 'event')} matched a course`}>
              {table.unmatched.length > 0 ? (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-ink">
                    {table.unmatched.length === 1 ? "1 event didn't match a course and isn't listed below" : `${table.unmatched.length} events didn't match a course and aren't listed below`}
                  </summary>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {table.unmatched.slice(0, 30).map((t, i) => (
                      <li key={i} className="break-words">
                        {t}
                      </li>
                    ))}
                    {table.unmatched.length > 30 ? <li>and {table.unmatched.length - 30} more</li> : null}
                  </ul>
                  <p className="mt-1">Juggle looks for your course codes in the event titles. Add anything that&apos;s missing with Add an item.</p>
                </details>
              ) : (
                <p>Every event is listed below.</p>
              )}
            </Banner>
          ) : null}

          {rows.length === 0 ? (
            <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
              No events matched your courses ({courses.map((c) => c.code).join(', ')}).
            </p>
          ) : null}
          {noWeight > 0 ? (
            <p className="text-sm text-ink-soft">
              {noWeight === 1 ? '1 ticked item has' : `${noWeight} ticked items have`} no weight yet, marked{' '}
              <span className="font-semibold text-tight">Check</span>. D2L calendars don&apos;t include weights, so copy them from your syllabus. Juggle
              plans little prep for items without one.
            </p>
          ) : null}

          <section aria-label="Calendar items">
            {rows.length > 0 ? (
              <div aria-hidden="true" className={`hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${GRID}`}>
                <span>Course</span>
                <span>Item</span>
                <span>Type</span>
                <span>Due date</span>
                <span>Time</span>
                <span>Weight %</span>
                <span />
              </div>
            ) : null}
            <ul className="mt-2 space-y-2">
              {rows.map((r, i) => {
                const name = r.title.trim() || `item ${i + 1}`;
                const check = needsWeight(r);
                const code = courses.find((c) => c.id === r.courseId)?.code;
                return (
                  <li key={r.key} data-check={check || undefined} className={rowSurface(check)}>
                    <div className="flex flex-wrap items-center justify-between gap-x-4">
                      <div className="flex flex-wrap items-center gap-x-3">
                        {code ? (
                          <span aria-hidden="true" className={`rounded-md px-2 py-0.5 text-xs font-semibold ${COURSE_CLASSES[courseColor(r.courseId, courses)].chip}`}>
                            {code}
                          </span>
                        ) : null}
                        <CheckRow
                          label={
                            <>
                              Add to my plan<span className="sr-only">: {name}</span>
                            </>
                          }
                          checked={r.include}
                          onChange={(include) => setRow(r.key, { include })}
                        />
                      </div>
                      {r.note ? (
                        <p className="flex items-start gap-1.5 text-sm text-ink-soft">
                          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
                          <span className="min-w-0 break-words">{r.note}</span>
                        </p>
                      ) : null}
                    </div>
                    {check ? <CheckStrip>Fill in the weight from your syllabus.</CheckStrip> : null}
                    {!r.include ? (
                      <p className="text-sm break-words text-ink-soft">
                        <span className="font-medium text-ink">{name}</span>
                        {[courses.find((c) => c.id === r.courseId)?.code, r.dueDate ? formatDate(r.dueDate) : ''].filter(Boolean).map((t) => `, ${t}`)}
                      </p>
                    ) : null}
                    <div role="group" aria-label={name} hidden={!r.include} className={r.include ? `grid grid-cols-2 gap-3 lg:items-start ${GRID}` : undefined}>
                      <CellSelect compact className="col-span-2 sm:col-span-1" label="Course" value={r.courseId} options={courseOptions} onChange={(courseId) => setRow(r.key, { courseId })} error={errors[`${r.key}.courseId`]} />
                      <CellInput compact className="col-span-2 sm:col-span-1" label="Item" value={r.title} placeholder="Quiz 2" onChange={(e) => setRow(r.key, { title: e.target.value })} error={errors[`${r.key}.title`]} />
                      <CellSelect compact className="col-span-2 sm:col-span-1" label="Type" value={r.type} options={DELIVERABLE_TYPES} onChange={(v) => setRow(r.key, { type: v as D2lRow['type'] })} />
                      <CellInput compact label="Due date" type="date" value={r.dueDate} onChange={(e) => setRow(r.key, { dueDate: e.target.value })} error={errors[`${r.key}.dueDate`]} />
                      <CellInput compact label="Time" type="time" value={r.dueTime} onChange={(e) => setRow(r.key, { dueTime: e.target.value })} error={errors[`${r.key}.dueTime`]} />
                      <CellInput
                        compact
                        label="Weight %"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        step="any"
                        value={r.weightPct}
                        onChange={(e) => setRow(r.key, { weightPct: e.target.value })}
                        error={errors[`${r.key}.weightPct`]}
                      />
                      <div className="flex items-end justify-end self-end lg:self-start">
                        <IconButton label={`Remove ${name}`} tone="danger" onClick={() => onRows(rows.filter((x) => x.key !== r.key))}>
                          <Icon name="trash" size={18} />
                        </IconButton>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button variant="ghost" size="sm" className="mt-2" icon={<Icon name="plus" size={16} />} onClick={() => onRows([...rows, blankD2lRow(courses[0].id)])}>
              Add an item
            </Button>
          </section>

          {included > 0 ? (
            <section aria-label="Weights after adding" className="space-y-1">
              {weightTotals(rows, courses).map(({ course, total }) => (
                <div key={course.id} className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${COURSE_CLASSES[courseColor(course.id, courses)].chip}`}>
                    {course.code}
                    <span className="sr-only">:</span>
                  </span>
                  <WeightsTotal total={total} />
                </div>
              ))}
            </section>
          ) : null}

          {error ? (
            <Banner tone="error" title="Your plan hasn't changed">
              {error}
            </Banner>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={confirm} disabled={included === 0 || !!state.lastRebalance} icon={<Icon name="check" size={18} />}>
              {included > 0 ? `Confirm & add ${plural(included, 'item')}` : 'Confirm & add'}
            </Button>
            <Button variant="ghost" onClick={onBack}>
              Back
            </Button>
            {included === 0 ? <p className="text-sm text-ink-soft">Tick at least one item to add.</p> : null}
            {errorCount > 0 ? <FormError>{errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} a fix before saving.</FormError> : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
