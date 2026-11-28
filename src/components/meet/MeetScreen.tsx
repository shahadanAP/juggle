import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { DateTime } from 'luxon';
import { commonTimes, freeShare, manualShare, type FreeShare } from '../../logic/meetup';
import { mondayOf } from '../../logic/time';
import { todayIso } from '../../lib/format';
import type { UserState } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Banner, Button, Icon, TextInput } from '../ui';
import { tzOf } from '../week/weekModel';
import { FreeGrid, hoursByDay } from './FreeGrid';
import { downloadPdf, meetingPdf, readSharePdf, sharePdf } from './sharePdf';

type Mode = 'share' | 'find' | null;
const MINUTES = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
] as const;

const clock = (min: number) => {
  const h = Math.floor(min / 60);
  return `${h % 12 === 0 ? 12 : h % 12}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};

/** Share when you are free (a PDF or a code, nothing else), or find the time a group has in common. */
export function MeetScreen({ state }: { state: UserState }) {
  const { input } = state;
  const tz = tzOf(input);
  const thisMonday = mondayOf(todayIso(tz));
  const [mode, setMode] = useState<Mode>(null);
  const [next, setNext] = useState<0 | 1>(0);
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState<30 | 60 | 120>(60);
  const fileInput = useRef<HTMLInputElement>(null);
  const [entering, setEntering] = useState<{ name: string; cells: ReadonlySet<string> } | null>(null);
  const [friends, setFriends] = useState<FreeShare[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const weekStart = DateTime.fromISO(thisMonday).plus({ weeks: next }).toISODate()!;
  const mine = useMemo(() => freeShare(input, weekStart, name || 'Me'), [input, weekStart, name]);
  const findWeek = friends[0]?.weekStart ?? thisMonday;
  const group = useMemo(() => [freeShare(input, findWeek, name || 'Me'), ...friends], [input, findWeek, name, friends]);
  const meetings = useMemo(() => commonTimes(group, minutes).slice(0, 8), [group, minutes]);
  const at = (ms: number) => DateTime.fromMillis(ms, { zone: tz });

  function addFriend(found: FreeShare) {
    if (friends[0] && friends[0].weekStart !== found.weekStart) return setProblem('Those times are for a different week than the others.');
    setFriends((f) => [...f.filter((x) => !(x.name === found.name && x.tz === found.tz)), found]);
    setProblem(null);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const found = readSharePdf(new Uint8Array(await file.arrayBuffer()));
    if (!found) return setProblem('That PDF wasn’t made by Juggle. Tap “Enter their free times” and fill it in for them.');
    addFriend(found);
  }

  function saveEntered() {
    if (!entering) return;
    if (entering.cells.size === 0) return setProblem('Tap at least one hour they are free.');
    addFriend(manualShare(entering.name, tz, findWeek, hoursByDay(entering.cells)));
    setEntering(null);
  }

  const back = (
    <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
      Back
    </Button>
  );

  return (
    <div className="space-y-4">
      <header className="on-brand planner-rule-blue relative overflow-hidden rounded-card bg-brand-700 px-4 py-2.5 text-white sm:px-5">
        <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-6 size-24 rounded-full bg-highlight" />
        <div className="relative flex flex-col pr-14 sm:flex-row sm:items-baseline sm:gap-3">
          <p className="meta text-brand-100">Group projects</p>
          <h1 className="font-display text-lg leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">Find a time to meet</h1>
        </div>
      </header>

      {mode === null ? (
        <section aria-labelledby="meet-q" className="mx-auto w-full max-w-xl rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <h2 id="meet-q" className="font-display text-xl font-extrabold text-ink">What do you want to do?</h2>
          <p className="mt-1 text-sm text-ink-soft">Only the times you are free are shared, never what you are busy with.</p>
          <div className="mt-4 grid gap-3">
            <ChoiceCard icon="download" title="Share my free times" description="A PDF or a short code to send to your group." onClick={() => setMode('share')} />
            <ChoiceCard icon="users" title="Find a time for the group" description="Paste your teammates’ codes and see when everyone is free." onClick={() => setMode('find')} />
          </div>
        </section>
      ) : null}

      {mode === 'share' ? (
        <section aria-labelledby="share-q" className="mx-auto w-full max-w-xl space-y-4 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="flex items-center justify-between">
            <h2 id="share-q" className="font-display text-xl font-extrabold text-ink">Your free times</h2>
            {back}
          </div>
          <AnswerButtons
            label="Which week?"
            options={[
              { value: 0, label: 'This week' },
              { value: 1, label: 'Next week' },
            ]}
            value={next}
            onAnswer={(v) => setNext(v === 1 ? 1 : 0)}
          />
          <TextInput label="Name on it" hint="So your group knows whose times these are." value={name} maxLength={40} placeholder="e.g. Sam" onChange={(e) => setName(e.target.value)} />
          <ul aria-label="Your free times by day" className="divide-y divide-line overflow-hidden rounded-card border border-line text-sm">
            {mine.days.map((windows, i) => (
              <li key={i} className="flex gap-3 px-3 py-2">
                <span className="w-16 shrink-0 font-bold text-ink">{DateTime.fromISO(weekStart).plus({ days: i }).toFormat('ccc d', { locale: 'en-US' })}</span>
                <span className="nums text-ink-soft">{windows.length === 0 ? 'Not free' : windows.map(([s, e]) => `${clock(s)} to ${clock(e)}`).join(', ')}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Icon name="download" size={16} />} onClick={() => downloadPdf(sharePdf(mine), `free-times-${weekStart}.pdf`)}>
              Download PDF
            </Button>
          </div>
          <p className="text-xs text-ink-muted">Send the PDF in a message or email. Anyone can open it, with or without Juggle. Times are 8 am to 10 pm in {tz.replace(/_/g, ' ')}. Classes, shifts and personal time all look the same: not free.</p>
        </section>
      ) : null}

      {mode === 'find' ? (
        <section aria-labelledby="find-q" className="mx-auto w-full max-w-xl space-y-4 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="flex items-center justify-between">
            <h2 id="find-q" className="font-display text-xl font-extrabold text-ink">Times everyone is free</h2>
            {back}
          </div>
          <AnswerButtons label="How long a meeting?" options={MINUTES} value={minutes} onAnswer={setMinutes} />
          {entering ? (
            <div className="space-y-3 rounded-card border border-line p-3">
              <TextInput label="Their name" value={entering.name} maxLength={40} placeholder="e.g. Jo" onChange={(e) => setEntering({ ...entering, name: e.target.value })} />
              <p className="text-sm text-ink-soft">Tap the hours they are free this week (ask them, or read it off their calendar).</p>
              <FreeGrid weekStart={findWeek} cells={entering.cells} onChange={(cells) => { setEntering({ ...entering, cells }); setProblem(null); }} />
              <div className="flex gap-2">
                <Button size="sm" onClick={saveEntered} icon={<Icon name="check" size={16} />}>Add them</Button>
                <Button size="sm" variant="ghost" onClick={() => { setEntering(null); setProblem(null); }}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm font-semibold text-ink">Add a teammate</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<Icon name="plus" size={16} />} onClick={() => { setEntering({ name: '', cells: new Set() }); setProblem(null); }}>
                  Enter their free times
                </Button>
                <Button size="sm" variant="secondary" icon={<Icon name="upload" size={16} />} onClick={() => fileInput.current?.click()}>
                  Upload their Juggle PDF
                </Button>
                <input ref={fileInput} type="file" accept="application/pdf" aria-label="Upload a Juggle PDF" className="sr-only" tabIndex={-1} onChange={(e) => void onFile(e)} />
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">They don&apos;t need Juggle: enter their free hours yourself. If they do use it, upload the PDF they made.</p>
            </div>
          )}
          {problem ? <p role="alert" className="text-sm font-medium text-over">{problem}</p> : null}
          <ul aria-label="People in the group" className="flex flex-wrap gap-2">
            <li className="rounded-full bg-brand-100 px-3 py-1 text-sm font-bold text-brand-900">You</li>
            {friends.map((f) => (
              <li key={f.name + f.tz} className="flex items-center gap-1 rounded-full bg-paper-sunk py-1 pr-1 pl-3 text-sm font-bold text-ink">
                {f.name}
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFriends((all) => all.filter((x) => x !== f))} className="grid size-6 place-items-center rounded-full hover:bg-line">
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
          {friends.length === 0 ? (
            <Banner tone="info" title="Add at least one teammate">Enter their free hours, or upload the PDF they made in Juggle.</Banner>
          ) : meetings.length === 0 ? (
            <Banner tone="warning" title="No time works for everyone">Try a shorter meeting, or ask someone to share a different week.</Banner>
          ) : (
            <ul aria-label="Times that work" className="space-y-2">
              {meetings.map((m) => (
                <li key={m.startMs} className="flex items-center justify-between gap-3 rounded-card bg-ok-bg px-3 py-3">
                  <span>
                    <span className="block font-bold text-ink">{at(m.startMs).toFormat('cccc, LLL d', { locale: 'en-US' })}</span>
                    <span className="nums text-sm text-ink-soft">{at(m.startMs).toFormat('h:mm a', { locale: 'en-US' })} to {at(m.endMs).toFormat('h:mm a', { locale: 'en-US' })}</span>
                  </span>
                  <span className="nums shrink-0 text-sm font-extrabold text-ok">{m.hours} h free</span>
                </li>
              ))}
            </ul>
          )}
          {friends.length > 0 ? (
            <Button variant="secondary" icon={<Icon name="download" size={16} />} onClick={() => downloadPdf(meetingPdf(group, meetings, tz, minutes), `times-we-can-meet-${findWeek}.pdf`)}>
              Download times as PDF
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
