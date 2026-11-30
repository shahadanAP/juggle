import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { MARKS_VERSION, atLeast } from '../../lib/d2l/extension';
import { track } from '../../lib/store';
import type { PlannerInput } from '../../types';
import { ago } from '../imports/d2lSnapshot';
import { plural } from '../imports/rows';
import { useD2lExtension } from '../imports/useD2lExtension';
import { EXTENSION_ZIP } from '../tutorials/links';
import { Button, Icon, Select, buttonClasses } from '../ui';
import { tzOf } from '../week/weekModel';
import { applyMarks, d2lMarks, newMarks, startsTicked, undoMarks, type D2lMark, type MarkChoice } from './marksModel';
import { pct } from './gradeText';
import { addMarksSeen, readMarksSeen } from './marksSeen';

const CARD = 'rounded-card border border-line bg-paper-raised px-4 py-3 shadow-card';

/**
 * Courses: marks from D2L through the Chrome extension. Off until the student turns it on; then each
 * new mark is matched to a graded item, and nothing is saved until they check it. Not in the demo.
 */
export function D2lMarks({ input, paused }: { input: PlannerInput; paused: boolean }) {
  const { mode, user, updateInput } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const { ext, waiting, timedOut, readNow, cancel, setMarks } = useD2lExtension();
  const [seen, setSeen] = useState(() => readMarksSeen(scope));
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<{ text: string; before: PlannerInput; after: PlannerInput } | null>(null);
  const snapshot = ext.kind === 'there' ? ext.status.snapshot : null;
  const on = ext.kind === 'there' && ext.status.marks === true;
  const tz = tzOf(input);
  const marks = useMemo(() => (on && snapshot?.grades ? d2lMarks(snapshot, input, tz) : []), [on, snapshot, input, tz]);

  if (mode !== 'signedIn' || ext.kind !== 'there') return null;

  if (ext.status.marks === undefined || !atLeast(ext.status.version, MARKS_VERSION)) {
    return (
      <section aria-label="Marks from D2L" className={`${CARD} space-y-2`}>
        <p className="text-sm text-ink">
          <span className="font-bold">Juggle can now read your marks from D2L.</span> Update the extension first: download it, unzip it over your old <span className="font-semibold">juggle-for-d2l</span> folder,
          press the reload arrow on Juggle in <span className="font-semibold">chrome://extensions</span>, then reload this page.
        </p>
        <a href={EXTENSION_ZIP} download className={buttonClasses('secondary', 'sm')}>
          <Icon name="download" size={16} />
          Download the update
        </a>
      </section>
    );
  }

  const fresh = newMarks(marks, seen);
  const { error } = ext.status;

  async function read() {
    setFailed(false);
    setDone(null);
    const got = await readNow();
    if (got?.grades) setOpen(true);
  }
  async function turnOn() {
    if (await setMarks(true)) await read();
    else setFailed(true);
  }
  function leaveOut(list: D2lMark[]) {
    setSeen(addMarksSeen(scope, list.map((m) => m.seenKey)));
  }
  function save(choices: MarkChoice[], left: D2lMark[]) {
    const before = input;
    const after = applyMarks(input, choices);
    updateInput((i) => applyMarks(i, choices));
    leaveOut(left);
    void track('d2l_marks_saved', { marks: choices.length });
    setDone({ text: `Saved ${plural(new Set(choices.map((c) => c.deliverableId)).size, 'mark')} from D2L.`, before, after });
    setOpen(false);
  }

  const problem =
    error === 'signed-out'
      ? 'D2L asked you to sign in. Sign in to D2L in this browser, then read again.'
      : error
        ? "The last read from D2L didn't work. Try again in a minute."
        : timedOut
          ? "D2L didn't finish in time. Check the D2L tab is signed in, then read again."
          : failed
            ? "The extension didn't answer. Reload this page and try again."
            : null;

  function statusLine(): string {
    if (waiting) return 'Reading D2L in another tab. Keep it open; this takes a few seconds.';
    if (!on) return 'Bring your marks in from D2L. Off until you turn it on, and you check every mark before it’s saved.';
    if (!snapshot?.grades) return 'Reading marks is on. Read D2L to get them.';
    const when = `read ${ago(snapshot.readAt)}`;
    if (fresh.length > 0) return `${plural(fresh.length, 'new mark')} from D2L · ${when}`;
    const leftOut = marks.filter((m) => !m.saved).length;
    if (leftOut > 0) return `No new marks on D2L · ${plural(leftOut, 'mark')} left out · ${when}`;
    if (marks.length > 0) return `No new marks on D2L · ${when}`;
    if (snapshot.skipped.some((s) => s.route.startsWith('grades/'))) return 'D2L didn’t let Juggle read marks for some of your courses, and the rest have none yet.';
    return `No marks on D2L for your courses yet · ${when}`;
  }

  return (
    <section aria-label="Marks from D2L" className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon name="chart" size={18} className="shrink-0 text-brand-700" />
        <p role="status" className="nums min-w-48 flex-1 text-sm text-ink">
          {done && !waiting ? done.text : statusLine()}
        </p>
        {waiting ? (
          <Button size="sm" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        ) : !on ? (
          <Button size="sm" onClick={() => void turnOn()} icon={<Icon name="download" size={16} />}>
            Turn on and read
          </Button>
        ) : (
          <>
            {done ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={paused}
                onClick={() => {
                  const { before, after } = done;
                  updateInput((i) => undoMarks(i, before, after));
                  setDone(null);
                }}
              >
                Undo
              </Button>
            ) : null}
            {!open && marks.some((m) => !m.saved) ? (
              <Button
                size="sm"
                variant={fresh.length > 0 ? 'primary' : 'secondary'}
                onClick={() => {
                  setDone(null);
                  setOpen(true);
                }}
              >
                {fresh.length > 0 ? 'Review' : 'Show D2L marks'}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => void read()} icon={<Icon name="refresh" size={16} />}>
              Read again
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setDone(null);
                void setMarks(false);
              }}
            >
              Turn off
            </Button>
          </>
        )}
      </div>
      {problem && !waiting ? <p className="text-sm font-medium text-ink">{problem}</p> : null}
      {open && on && snapshot && !waiting ? (
        <Review
          key={snapshot.readAt}
          marks={marks.filter((m) => !m.saved)}
          same={marks.filter((m) => m.saved).length}
          input={input}
          seen={seen}
          paused={paused}
          onSave={save}
          onClose={(left) => {
            leaveOut(left);
            setOpen(false);
          }}
        />
      ) : null}
    </section>
  );
}

/** Each mark, the item it goes to, and a tick. */
function Review({
  marks,
  same,
  input,
  seen,
  paused,
  onSave,
  onClose,
}: {
  marks: D2lMark[];
  /** Marks the plan already has. */
  same: number;
  input: PlannerInput;
  seen: ReadonlySet<string>;
  paused: boolean;
  onSave: (choices: MarkChoice[], left: D2lMark[]) => void;
  onClose: (left: D2lMark[]) => void;
}) {
  const [ticked, setTicked] = useState<Record<string, boolean>>(() => Object.fromEntries(marks.map((m) => [m.key, startsTicked(m, seen)])));
  const [items, setItems] = useState<Record<string, string>>({});
  const itemOf = (m: D2lMark) => items[m.key] ?? m.deliverableId ?? '';
  const choices = marks.flatMap((m): MarkChoice[] => (ticked[m.key] && itemOf(m) ? [{ mark: m, deliverableId: itemOf(m) }] : []));
  const left = marks.filter((m) => !choices.some((c) => c.mark === m));
  const current = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  const courses = input.courses.filter((c) => marks.some((m) => m.course.id === c.id));

  function notesFor(m: D2lMark): string {
    const id = itemOf(m);
    if (!id) return [m.note, 'Pick the item this mark is for, or leave it out.'].filter(Boolean).join(' ');
    const others = ticked[m.key] ? choices.filter((c) => c.deliverableId === id).length - 1 : 0;
    const had = ticked[m.key] ? current.get(id) : undefined;
    return [m.note, others > 0 ? `Averaged with ${plural(others, 'other mark')} for the same item.` : null, had !== undefined ? `Replaces ${pct(had)}.` : null].filter(Boolean).join(' ');
  }

  return (
    <div className="space-y-4 border-t border-line pt-3">
      <p className="text-sm text-ink-soft">{marks.length === 0 ? 'Nothing left to add: the marks on D2L are in Juggle.' : 'Check where each mark goes. Nothing is saved until you press Save.'}</p>
      {courses.map((c) => (
        <section key={c.id} aria-label={`${c.code} marks from D2L`}>
          <h3 className="text-sm font-bold text-ink">{c.code}</h3>
          <ul className="divide-y divide-line">
            {marks
              .filter((m) => m.course.id === c.id)
              .map((m) => {
                const id = itemOf(m);
                const notes = notesFor(m);
                return (
                  <li key={m.key} className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-center">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-brand-700"
                        checked={!!ticked[m.key] && !!id}
                        disabled={!id}
                        onChange={(e) => {
                          const yes = e.target.checked;
                          setTicked((t) => ({ ...t, [m.key]: yes }));
                        }}
                      />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-semibold break-words text-ink">{m.name}</span>
                        <span className="nums text-ink-soft">
                          {m.points} · <span className="font-bold text-ink">{pct(m.pct)}</span>
                        </span>
                      </span>
                    </label>
                    <Select
                      label={`Item for ${m.name}`}
                      hideLabel
                      value={id}
                      onChange={(e) => {
                        const value = e.target.value;
                        setItems((all) => ({ ...all, [m.key]: value }));
                        setTicked((t) => ({ ...t, [m.key]: value !== '' }));
                      }}
                      options={[{ value: '', label: 'Leave this mark out' }, ...c.deliverables.map((d) => ({ value: d.id, label: d.weightPct > 0 ? `${d.title} (${pct(d.weightPct)})` : d.title }))]}
                    />
                    {notes ? <p className="text-xs text-ink-muted sm:col-span-2">{notes}</p> : null}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {same > 0 && marks.length > 0 ? <p className="text-xs text-ink-muted">{same === 1 ? '1 more mark already matches.' : `${same} more marks already match.`}</p> : null}
      {paused ? <p className="text-sm text-ink-soft">Review the change waiting on This week first.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {marks.length > 0 ? (
          <Button size="sm" disabled={paused || choices.length === 0} onClick={() => onSave(choices, left)} icon={<Icon name="check" size={16} />}>
            Save {plural(choices.length, 'mark')}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => onClose(marks)}>
          {marks.length > 0 ? 'Not now' : 'Close'}
        </Button>
      </div>
    </div>
  );
}
