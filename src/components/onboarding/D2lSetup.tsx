import { useId, useRef, useState } from 'react';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import { formatDate } from '../../lib/format';
import { track } from '../../lib/store';
import type { Course, Deliverable } from '../../types';
import { D2lSource, type D2lSourceKind } from '../imports/D2lSource';
import type { D2lRead, D2lRow } from '../imports/d2lModel';
import { plural } from '../imports/rows';
import { Banner, Button, Card, Icon } from '../ui';
import { CheckRow } from './cells';
import { formatHHMM, isValidDate } from './model';

type Picked = D2lRead & { source: D2lSourceKind };

const UNMATCHED_SHOWN = 20;

function joinCodes(codes: string[]): string {
  if (codes.length <= 1) return codes[0] ?? '';
  return `${codes.slice(0, -1).join(', ')} and ${codes[codes.length - 1]}`;
}

/** Rows that can be added now: ticked, with a date, for a course that's still in the list. */
function addableRows(rows: D2lRow[], courses: Course[]): D2lRow[] {
  return rows.filter((r) => r.include && isValidDate(r.dueDate) && courses.some((c) => c.id === r.courseId));
}

/**
 * "Pull due dates from D2L" in the Courses step. The calendar link needs an account (Juggle's server
 * reads it); the downloaded `.ics` file is read on this device, so it works signed out and in the demo.
 * Matched events show as ticked rows per course; ones the outline already has start unticked.
 * Ticked rows join the draft courses at 0% weight, for the student to fill in from the outline.
 */
export function D2lSetup({
  courses,
  tz,
  signedIn,
  locked,
  onAdd,
  onUndo,
}: {
  courses: Course[];
  tz: string;
  /** Signed in with an account: the link option is offered. */
  signedIn: boolean;
  /** A course is open in the confirm table, so nothing can be added until it's confirmed. */
  locked: boolean;
  /** Adds the rows to the draft courses and returns the new graded items. */
  onAdd: (rows: D2lRow[]) => Deliverable[];
  onUndo: (added: Deliverable[]) => void;
}) {
  const ids = useId();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [added, setAdded] = useState<{ items: Deliverable[]; text: string } | null>(null);
  const [round, setRound] = useState(0);
  const pickRef = useRef<HTMLDivElement>(null);

  const rows = picked ? picked.rows.filter((r) => courses.some((c) => c.id === r.courseId)) : [];
  const ready = addableRows(rows, courses);
  const groups = courses.map((course) => ({ course, rows: rows.filter((r) => r.courseId === course.id) })).filter((g) => g.rows.length > 0);
  const stillThere = added?.items.some((d) => courses.some((c) => c.id === d.courseId && c.deliverables.some((x) => x.id === d.id))) ?? false;

  function setRow(key: string, include: boolean) {
    setPicked((p) => (p ? { ...p, rows: p.rows.map((r) => (r.key === key ? { ...r, include } : r)) } : p));
  }

  function add() {
    if (!picked || ready.length === 0 || locked) return;
    const items = onAdd(ready);
    const codes = [...new Set(items.map((d) => courses.find((c) => c.id === d.courseId)?.code ?? ''))].filter(Boolean);
    setAdded({ items, text: `Added ${plural(items.length, 'due date')} to ${joinCodes(codes)}.` });
    void track('deliverables_added', { count: items.length, source: picked.source, where: 'onboarding' });
    setPicked(null);
    setRound((r) => r + 1);
  }

  function undo() {
    if (!added) return;
    onUndo(added.items);
    setAdded(null);
  }

  return (
    <Card
      title="Pull due dates from D2L"
      headingLevel={3}
      description="Juggle matches each calendar event to a course by its code. You pick what's added."
    >
      <div className="space-y-4">
        {added ? (
          <Banner
            tone="success"
            title={added.text}
            onDismiss={() => setAdded(null)}
            action={
              stillThere ? (
                <Button size="sm" variant="secondary" onClick={undo}>
                  Undo
                </Button>
              ) : undefined
            }
          >
            They start at 0% weight. Tap Edit on a course to fill in weights from its outline.
          </Banner>
        ) : null}

        {picked ? (
          <div ref={pickRef} tabIndex={-1} className="space-y-5 focus:outline-none">
            <p className="text-sm text-ink-soft">
              <span className="nums font-semibold text-ink">
                {picked.total - picked.unmatched.length} of {plural(picked.total, 'event')}
              </span>{' '}
              matched your courses. Untick anything you don&apos;t want.
            </p>

            {groups.length === 0 ? (
              <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
                No events matched your courses ({courses.map((c) => c.code).join(', ')}). Juggle looks for the course code in each event&apos;s title.
              </p>
            ) : null}

            {groups.map(({ course, rows: mine }) => {
              const on = mine.filter((r) => r.include).length;
              return (
                <section key={course.id} aria-labelledby={`${ids}-${course.id}`}>
                  <h4 id={`${ids}-${course.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-ink">
                    <span className={`rounded-md px-2 py-0.5 ${COURSE_CLASSES[courseColor(course.id, courses)].chip}`}>{course.code}</span>
                    <span className="nums font-normal text-ink-soft">
                      {on} of {mine.length} ticked
                    </span>
                  </h4>
                  <ul className="mt-2 divide-y divide-line rounded-control border border-line bg-paper">
                    {mine.map((r) => (
                      <li key={r.key} data-d2l-row="" className="px-3 py-0.5">
                        <CheckRow
                          checked={r.include}
                          onChange={(include) => setRow(r.key, include)}
                          label={
                            <span className="flex flex-col py-1.5">
                              <span className="break-words">{r.title}</span>{' '}
                              <span className="nums text-xs font-normal text-ink-muted">
                                {isValidDate(r.dueDate) ? `${formatDate(r.dueDate, tz)} · ${formatHHMM(r.dueTime || '23:59')}` : 'No date in the calendar'}
                              </span>
                            </span>
                          }
                        />
                        {r.note ? (
                          <p className="mb-2 -mt-0.5 flex items-start gap-1.5 pl-7.5 text-sm text-ink-soft">
                            <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
                            <span className="min-w-0 break-words">{r.note}</span>
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}

            {picked.unmatched.length > 0 ? (
              <section aria-labelledby={`${ids}-none`}>
                <h4 id={`${ids}-none`} className="text-sm font-semibold text-ink">
                  Not matched to a course <span className="nums font-normal text-ink-soft">({picked.unmatched.length})</span>
                </h4>
                <p className="text-sm text-ink-muted">No course code in the title, so these aren&apos;t added.</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-ink-soft">
                  {picked.unmatched.slice(0, UNMATCHED_SHOWN).map((t, i) => (
                    <li key={i} className="break-words">
                      {t}
                    </li>
                  ))}
                  {picked.unmatched.length > UNMATCHED_SHOWN ? <li>and {picked.unmatched.length - UNMATCHED_SHOWN} more</li> : null}
                </ul>
              </section>
            ) : null}

            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={add} disabled={ready.length === 0 || locked} icon={<Icon name="plus" size={18} />}>
                  {ready.length > 0 ? `Add ${plural(ready.length, 'due date')}` : 'Add due dates'}
                </Button>
                <Button variant="ghost" onClick={() => setPicked(null)}>
                  Choose another calendar
                </Button>
              </div>
              <p className="text-sm text-ink-muted">
                {locked
                  ? "Confirm or discard the course you're checking above first."
                  : ready.length === 0
                    ? 'Tick at least one due date to add.'
                    : 'They join their courses at 0% weight. You can fill in weights from each outline.'}
              </p>
            </div>
          </div>
        ) : (
          <D2lSource
            key={round}
            courses={courses}
            tz={tz}
            linkAvailable={signedIn}
            signedIn={signedIn}
            howTo={
              signedIn ? (
                <p>
                  In D2L, open <span className="font-medium text-ink">Calendar</span>, choose <span className="font-medium text-ink">Subscribe</span>, pick All
                  Calendars and copy the link.
                </p>
              ) : (
                <p>
                  In D2L, open <span className="font-medium text-ink">Calendar</span>, choose <span className="font-medium text-ink">Subscribe</span> and copy
                  the link. Open that link in your browser to download the .ics file, then pick it here.
                </p>
              )
            }
            linkOffNote={signedIn ? undefined : 'Pasting the link instead works once you sign in.'}
            manual={signedIn ? 'You can open the calendar file instead, or add the dates to each course by hand.' : 'You can add the dates to each course by hand instead.'}
            fileLabel={signedIn ? 'Or open a calendar file' : 'D2L calendar file (.ics)'}
            fileHint="Read on this device. Nothing is added until you pick the due dates."
            readOptions={{ existingLabel: 'Already in this course as' }}
            trackProps={{ where: 'onboarding' }}
            readVariant="secondary"
            onRead={(source, next) => {
              setAdded(null);
              setPicked({ ...next, source });
              setTimeout(() => pickRef.current?.focus(), 0);
            }}
          />
        )}
      </div>
    </Card>
  );
}
