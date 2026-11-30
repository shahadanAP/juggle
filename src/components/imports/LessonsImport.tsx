import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { lessonNotes } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { FILES_VERSION, atLeast, getCourseFile, type FileError } from '../../lib/d2l/extension';
import { formatDate, formatHours, todayIso } from '../../lib/format';
import { pdfText } from '../../lib/lessons/pdfText';
import { track } from '../../lib/store';
import type { Course, Lesson, UserState } from '../../types';
import { LessonFacts, LevelBadge, StudySteps, TopicChips } from '../lessons/LessonParts';
import { ConnectHelp } from '../tutorials/ConnectHelp';
import { CellInput, CellSelect, CheckRow } from '../onboarding/cells';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon, LoadingState } from '../ui';
import { tzOf } from '../week/weekModel';
import { AddedPanel, FileField, ImportHeader, PendingChangeBanner } from './ImportParts';
import { addLessons, clampWeek, defaultPicks, fileChoices, lessonFromText, mondayOf, withHours, type FileChoice } from './lessonsModel';
import { plural } from './rows';
import { taskHours } from './planChange';
import { usePlanChange } from './usePlanChange';
import { useD2lExtension } from './useD2lExtension';

const AI_BATCH = 6;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

interface Row {
  key: string;
  title: string;
  courseId: string;
  status: 'waiting' | 'reading' | 'done' | 'failed';
  message?: string;
  lesson?: Lesson;
  excerpt?: string;
  include: boolean;
}

const FILE_ERRORS: Record<FileError, string> = {
  'no-extension': "The extension didn't answer. Check it's on in chrome://extensions.",
  slow: 'D2L took too long to send this file. Try it again in a minute.',
  'signed-out': 'D2L asked you to sign in. Sign in to D2L, then try again.',
  'too-big': 'Over 25 MB, so Juggle skipped it.',
  'not-pdf': "This isn't a PDF Juggle can read.",
  'no-tab': "D2L didn't open in time. Open D2L in another tab and try again.",
  failed: "D2L didn't send this file.",
};

/** `/import/lessons`: lecture PDFs from D2L (or one from this computer) → level, hours and a study plan each → check → added. */
export function LessonsImport({ state }: { state: UserState }) {
  const { mode } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const ids = useId();
  const plan = usePlanChange();
  const { ext, waiting, readNow } = useD2lExtension();
  const [picks, setPicks] = useState<Set<string> | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [reading, setReading] = useState(false);
  const [uploadCourse, setUploadCourse] = useState(input.courses[0]?.id ?? '');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const cancelled = useRef(false);
  // Leaving the screen stops reading: no more files are fetched from D2L and no more AI notes asked for.
  useEffect(
    () => () => {
      cancelled.current = true;
    },
    [],
  );

  const snapshot = ext.kind === 'there' ? ext.status.snapshot : null;
  const choices = useMemo(() => (snapshot?.files ? fileChoices(snapshot, input, tz, today) : null), [snapshot, input, tz, today]);
  const picked = picks ?? (choices ? defaultPicks(choices) : new Set<string>());

  const header = (
    <ImportHeader
      title="Lessons from D2L"
      icon="book"
      lead="Juggle reads your lecture PDFs, rates how hard each one is, and plans the time to learn it. You check every lesson before it's added."
    />
  );

  if (input.courses.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <EmptyState title="No courses yet" description="Juggle files each lesson under its course. Add your courses first." action={<ButtonLink to="/start">Add courses</ButtonLink>} />
      </div>
    );
  }

  function setRow(key: string, patch: Partial<Row>) {
    setRows((rs) => (rs ? rs.map((r) => (r.key === key ? { ...r, ...patch } : r)) : rs));
  }

  /** Reads one PDF's text in this browser and measures it. */
  async function measureInto(row: Row, bytes: Uint8Array, base: { module: string; week: string }) {
    try {
      const text = await pdfText(bytes);
      const { lesson, excerpt } = lessonFromText({ id: row.key, courseId: row.courseId, title: row.title, ...base }, text.pages, text.totalPages);
      setRow(row.key, { status: 'done', lesson, excerpt });
      return { ...row, status: 'done' as const, lesson, excerpt };
    } catch {
      setRow(row.key, { status: 'failed', message: "Juggle couldn't open this PDF. It may be protected or damaged." });
      return null;
    }
  }

  /** Topics and an approach from the AI, a few lessons at a time. Signed in only; silent when it fails. */
  async function addNotes(done: Row[]) {
    if (mode !== 'signedIn') return;
    const byCourse = new Map<string, Row[]>();
    for (const r of done) byCourse.set(r.courseId, [...(byCourse.get(r.courseId) ?? []), r]);
    for (const [courseId, list] of byCourse) {
      const code = input.courses.find((c) => c.id === courseId)?.code ?? '';
      for (let i = 0; i < list.length && !cancelled.current; i += AI_BATCH) {
        const batch = list.slice(i, i + AI_BATCH);
        try {
          const res = await lessonNotes({ courseCode: code, lessons: batch.map((r) => ({ key: r.key, title: r.title.slice(0, 200), excerpt: r.excerpt ?? '' })) });
          for (const n of res.lessons) {
            setRows((rs) => (rs ? rs.map((r) => (r.key === n.key && r.lesson ? { ...r, lesson: { ...r.lesson, topics: n.topics, approach: n.approach } } : r)) : rs));
          }
        } catch {
          // Notes are extra: the level, hours and study plan already came from the measurements.
        }
      }
    }
  }

  async function readPicked() {
    if (!choices) return;
    const list = choices.groups.flatMap((g) => g.files).filter((f) => picked.has(f.key));
    if (list.length === 0) return;
    cancelled.current = false;
    setReading(true);
    const start: Row[] = list.map((f) => ({ key: f.key, title: f.file.title, courseId: f.courseId, status: 'waiting', include: true }));
    setRows(start);
    const done: Row[] = [];
    for (const [i, f] of list.entries()) {
      if (cancelled.current) break;
      setRow(f.key, { status: 'reading' });
      const got = await getCourseFile(f.file.orgUnitId, f.file.topicId);
      if (!got.ok) {
        setRow(f.key, { status: 'failed', message: FILE_ERRORS[got.error] });
        continue;
      }
      const row = await measureInto(start[i], got.bytes, { module: f.file.module, week: f.week });
      if (row) done.push(row);
    }
    await addNotes(done);
    setReading(false);
    void track('lessons_read', { picked: list.length, read: done.length });
  }

  async function readUpload(file: File) {
    setUploadError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('That file is over 25 MB. Try a smaller PDF.');
      return;
    }
    const course = input.courses.find((c) => c.id === uploadCourse) ?? input.courses[0];
    cancelled.current = false;
    setReading(true);
    const row: Row = { key: `file:${course.id}:${file.name}:${file.size}`, title: file.name.replace(/\.pdf$/i, ''), courseId: course.id, status: 'reading', include: true };
    setRows((rs) => [...(rs ?? []).filter((r) => r.key !== row.key), row]);
    const done = await measureInto(row, new Uint8Array(await file.arrayBuffer()), { module: '', week: clampWeek(mondayOf(`${today}T12:00:00`, tz), input, tz) });
    if (done) await addNotes([done]);
    setReading(false);
    void track('lessons_read', { picked: 1, read: done ? 1 : 0, source: 'file' });
  }

  function confirm() {
    const lessons = (rows ?? []).filter((r) => r.include && r.lesson).map((r) => r.lesson as Lesson);
    if (lessons.length === 0) return;
    if (plan.apply(addLessons(input, lessons))) void track('lessons_added', { count: lessons.length });
  }

  // ---------- Added ----------
  if (plan.applied && rows) {
    const added = rows.filter((r) => r.include && r.lesson);
    const ids = new Set(added.map((r) => r.lesson?.id));
    // The weekly study of each lesson's course and week carries it.
    const weeks = [...new Set(added.map((r) => `upkeep:${r.lesson?.courseId}:${r.lesson?.week}`))];
    const hours = added.reduce((h, r) => h + (r.lesson?.hours ?? 0), 0);
    const planned = taskHours(plan.applied.after.schedule, weeks);
    return (
      <div className="space-y-5">
        {header}
        <AddedPanel
          title={`${plural(ids.size, 'lesson')} added`}
          change={plan.applied}
          canUndo={plan.canUndo}
          summary={
            <p className="nums">
              {formatHours(hours)} of study, in the weeks you picked. Each one shows on This week under its course, and its study plan is on Lessons.
              {planned.unplaced > 0 ? ` ${formatHours(planned.unplaced)} of study couldn't be placed. See the options on This week.` : ''}
            </p>
          }
          onUndo={() => plan.undo()}
          againLabel="Read more lessons"
          onAgain={() => {
            plan.reset();
            setRows(null);
            setPicks(null);
          }}
          extraLink={{ to: '/lessons', label: 'See your lessons' }}
        />
      </div>
    );
  }

  // ---------- Reading and checking ----------
  if (rows) {
    const done = rows.filter((r) => r.status === 'done' && r.lesson);
    const failed = rows.filter((r) => r.status === 'failed');
    const left = rows.filter((r) => r.status === 'waiting' || r.status === 'reading').length;
    const included = done.filter((r) => r.include).length;
    const courseOf = (id: string) => input.courses.find((c) => c.id === id);
    return (
      <div className="space-y-5">
        {header}
        <PendingChangeBanner />
        <Card
          title={reading ? 'Reading your lessons…' : 'Check your lessons'}
          description={reading ? 'Each PDF is read in this browser. Nothing is saved yet.' : 'Tick what to plan, and fix the hours or week if Juggle got them wrong. Nothing is saved until you confirm.'}
        >
          <div className="space-y-4">
            {reading ? (
              <div className="flex flex-wrap items-center gap-3" role="status">
                <span className="nums text-sm font-medium text-ink">
                  {rows.length - left} of {plural(rows.length, 'lesson')} read
                </span>
                <Button variant="ghost" size="sm" onClick={() => (cancelled.current = true)}>
                  Stop after this one
                </Button>
              </div>
            ) : null}
            <ul className="space-y-3">
              {rows.map((r) => {
                const course = courseOf(r.courseId);
                return (
                  <li key={r.key} className={`rounded-card border p-4 ${r.status === 'done' && r.include ? 'border-brand-200 bg-paper' : 'border-line bg-paper-raised'}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {course ? <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">{course.code}</span> : null}
                      <span className="min-w-0 flex-1 font-semibold break-words text-ink">{r.title}</span>
                      {r.lesson ? <LevelBadge level={r.lesson.level} /> : null}
                    </div>
                    {r.status === 'waiting' ? <p className="mt-1 text-sm text-ink-muted">Waiting…</p> : null}
                    {r.status === 'reading' ? (
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
                        <Icon name="refresh" size={14} className="animate-spin motion-reduce:animate-none" /> Reading…
                      </p>
                    ) : null}
                    {r.status === 'failed' ? (
                      <p className="mt-1 flex items-start gap-1.5 text-sm text-ink">
                        <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
                        <span>{r.message}</span>
                      </p>
                    ) : null}
                    {r.lesson ? (
                      <div className="mt-2 space-y-3">
                        <LessonFacts lesson={r.lesson} />
                        <TopicChips topics={r.lesson.topics} />
                        {!reading ? (
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[auto_8rem_11rem] sm:items-end">
                            <CheckRow
                              className="col-span-2 sm:col-span-1"
                              label={
                                <>
                                  Add to my plan<span className="sr-only">: {r.title}</span>
                                </>
                              }
                              checked={r.include}
                              onChange={(include) => setRow(r.key, { include })}
                            />
                            <CellInput
                              label="Hours"
                              type="number"
                              inputMode="decimal"
                              min={0.25}
                              max={10}
                              step={0.25}
                              value={r.lesson.hours}
                              onChange={(e) => {
                                const h = Number(e.target.value);
                                if (r.lesson && Number.isFinite(h) && h > 0) setRow(r.key, { lesson: withHours(r.lesson, h) });
                              }}
                            />
                            <CellInput
                              label="Study in week of"
                              type="date"
                              value={r.lesson.week}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (r.lesson && /^\d{4}-\d\d-\d\d$/.test(v)) setRow(r.key, { lesson: { ...r.lesson, week: clampWeek(mondayOf(`${v}T12:00:00`, tz), input, tz) } });
                              }}
                            />
                          </div>
                        ) : null}
                        <StudySteps lesson={r.lesson} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {!reading ? (
              <>
                {failed.length > 0 && done.length > 0 ? <p className="text-sm text-ink-soft">{plural(failed.length, 'file')} couldn&apos;t be read and won&apos;t be added.</p> : null}
                {plan.error ? (
                  <Banner tone="error" title="Your plan hasn't changed">
                    {plan.error}
                  </Banner>
                ) : null}
                <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                  <Button onClick={confirm} disabled={included === 0 || !!state.lastRebalance} icon={<Icon name="check" size={18} />}>
                    {included > 0 ? `Add ${plural(included, 'lesson')} to my plan` : 'Add to my plan'}
                  </Button>
                  <Button variant="ghost" onClick={() => setRows(null)}>
                    Back
                  </Button>
                  {included > 0 ? (
                    <p className="nums text-sm text-ink-soft">{formatHours(done.filter((r) => r.include).reduce((h, r) => h + (r.lesson?.hours ?? 0), 0))} of study in total.</p>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </Card>
      </div>
    );
  }

  // ---------- Pick ----------
  const upload = (
    <div className="grid gap-3 sm:grid-cols-[12rem_1fr] sm:items-start">
      <CellSelect label="Course" value={uploadCourse} options={input.courses.map((c) => ({ value: c.id, label: c.code }))} onChange={setUploadCourse} />
      <FileField
        id={`${ids}-pdf`}
        label="Or open a PDF from this computer"
        hint="A lecture deck or reading. It's read in this browser."
        accept=".pdf,application/pdf"
        disabled={reading}
        error={uploadError}
        onPick={(f) => void readUpload(f)}
      />
    </div>
  );

  let body;
  if (ext.kind === 'checking') body = <LoadingState label="Looking for the Juggle extension…" />;
  else if (ext.kind === 'absent') {
    body = (
      <div className="space-y-4">
        <p className="text-ink-soft">Juggle reads your lecture PDFs through the Juggle extension for Chrome or Edge, in your own signed-in D2L tab.</p>
        <ConnectHelp open />
        {upload}
      </div>
    );
  } else if (!atLeast(ext.status.version, FILES_VERSION)) {
    body = (
      <div className="space-y-4">
        <Banner tone="info" title="Update the extension to read lessons">
          Run <code className="font-mono text-sm">npm run build:extension</code>, press the reload arrow on Juggle for D2L in chrome://extensions, then reload this page.
        </Banner>
        {upload}
      </div>
    );
  } else if (snapshot && !snapshot.files) {
    body = (
      <div className="space-y-4">
        <p className="text-ink-soft">Your last D2L read is from before the extension could list lessons. Read D2L again to see them.</p>
        <Button onClick={() => void readNow()} loading={waiting} loadingText="Reading D2L…" icon={<Icon name="refresh" size={16} />}>
          Read D2L again
        </Button>
        {upload}
      </div>
    );
  } else if (!snapshot || !choices) {
    body = (
      <div className="space-y-4">
        <p className="text-ink-soft">Open D2L once, signed in, so the extension can list your lessons.</p>
        <Button onClick={() => void readNow()} loading={waiting} loadingText="Reading D2L…" icon={<Icon name="arrow-up-right" size={16} />}>
          Open D2L and read
        </Button>
        {upload}
      </div>
    );
  } else {
    const contentBlocked = snapshot.skipped.some((s) => s.route.startsWith('content/'));
    body = (
      <div className="space-y-5">
        {choices.groups.length === 0 ? (
          <Banner tone="info" title="No lecture PDFs found">
            {contentBlocked ? "D2L didn't let Juggle read your course content." : 'Your matched courses have no PDFs in their D2L Content.'} You can open a PDF from this computer instead.
          </Banner>
        ) : (
          <p className="nums text-sm text-ink-soft">
            {plural(choices.groups.reduce((n, g) => n + g.files.length, 0), 'PDF')} in your D2L courses. Juggle ticked the new ones from this week on; reading takes a few seconds each.
          </p>
        )}
        {choices.groups.map(({ course, files }) => (
          <FileGroup key={course.id} course={course} files={files} picked={picked} onChange={(next) => setPicks(next)} />
        ))}
        {choices.unmatched.length > 0 ? (
          <p className="text-sm text-ink-soft">
            Not matched to your courses, so not listed: {choices.unmatched.map((u) => `${u.name} (${u.count})`).join(', ')}.
          </p>
        ) : null}
        {choices.groups.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={() => void readPicked()} disabled={picked.size === 0} icon={<Icon name="book" size={18} />}>
              {picked.size > 0 ? `Read ${plural(picked.size, 'lesson')}` : 'Read lessons'}
            </Button>
            <Button variant="ghost" onClick={() => void readNow()} loading={waiting} loadingText="Reading D2L…" icon={<Icon name="refresh" size={16} />}>
              Read D2L again
            </Button>
          </div>
        ) : null}
        {upload}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      <Card>{body}</Card>
      <p className="flex items-start gap-2 text-sm text-ink-soft">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
        <span>
          Files are read in your browser. Juggle&apos;s code sets each level and its hours; when you&apos;re signed in, only a short opening of each file goes to Google&apos;s Gemini to name its topics.
        </span>
      </p>
    </div>
  );
}

/** One course's PDFs with a tick each, in D2L's order, plus "tick all". */
function FileGroup({ course, files, picked, onChange }: { course: Course; files: FileChoice[]; picked: Set<string>; onChange: (next: Set<string>) => void }) {
  const on = files.filter((f) => picked.has(f.key)).length;
  const toggle = (keys: string[], value: boolean) => {
    const next = new Set(picked);
    for (const k of keys) {
      if (value) next.add(k);
      else next.delete(k);
    }
    onChange(next);
  };
  return (
    <section aria-label={course.code}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="rounded-md bg-brand-50 px-2 py-0.5 text-brand-800">{course.code}</span>
          <span className="nums font-normal text-ink-soft">
            {on} of {files.length} ticked
          </span>
        </h3>
        <Button variant="ghost" size="sm" onClick={() => toggle(files.map((f) => f.key), on < files.length)}>
          {on < files.length ? 'Tick all' : 'Untick all'}
        </Button>
      </div>
      <ul className="mt-2 divide-y divide-line rounded-control border border-line bg-paper">
        {files.map((f) => (
          <li key={f.key} className="px-3 py-0.5">
            <CheckRow
              checked={picked.has(f.key)}
              onChange={(v) => toggle([f.key], v)}
              label={
                <span className="flex flex-col py-1.5">
                  <span className="break-words">{f.file.title}</span>
                  <span className="nums text-xs font-normal text-ink-muted">
                    {[f.file.module, `Week of ${formatDate(f.week, undefined, { weekday: false })}`, f.already ? 'Already in your plan' : f.past ? 'Week is over' : ''].filter(Boolean).join(' · ')}
                  </span>
                </span>
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
