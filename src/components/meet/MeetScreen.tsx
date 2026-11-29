import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { DateTime } from 'luxon';
import { commonTimes, freeShare, manualShare, type FreeShare } from '../../logic/meetup';
import { mondayOf } from '../../logic/time';
import { todayIso } from '../../lib/format';
import type { UserState } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Banner, Button, Icon, PageHeader, TextInput } from '../ui';
import { tzOf } from '../week/weekModel';
import { FreeGrid, hoursByDay } from './FreeGrid';
import { downloadPdf, meetingPdf, readSharePdf, sharePdf } from './sharePdf';
import { drawFreeWeek, freeWeekPng } from './freeImage';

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

/** The share image, drawn live: what you see here is exactly the picture that gets sent. */
function FreeWeekPreview({ share }: { share: FreeShare }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawFreeWeek(canvas.current, share);
  }, [share]);
  return <canvas ref={canvas} role="img" aria-label={`${share.name || 'My'} free time for the week, as a calendar image`} className="block h-auto w-full rounded-[18px] border border-line shadow-[0_18px_40px_-26px_rgb(15_16_19/0.4)]" />;
}

async function saveImage(share: FreeShare, filename: string): Promise<'shared' | 'saved' | 'failed'> {
  const blob = await freeWeekPng(share);
  if (!blob) return 'failed';
  const file = new File([blob], filename, { type: 'image/png' });
  // Phones: the system share sheet (Messages, WhatsApp, Discord…). Elsewhere: a download.
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title: 'My free time' });
      return 'shared';
    } catch {
      /* cancelled: fall through to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

async function copyImage(share: FreeShare): Promise<boolean> {
  const blob = await freeWeekPng(share);
  const C = (window as unknown as { ClipboardItem?: new (items: Record<string, Blob>) => unknown }).ClipboardItem;
  if (!blob || !C || !navigator.clipboard?.write) return false;
  try {
    await navigator.clipboard.write([new C({ 'image/png': blob }) as ClipboardItem]);
    return true;
  } catch {
    return false;
  }
}

/** Share when you are free (an image, a PDF or a code, nothing else), or find the time a group has in common. */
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
  const [sent, setSent] = useState<string | null>(null);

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
      <PageHeader kicker="Group projects" title="Find a time to meet" className="mb-0" />

      {mode === null ? (
        <section aria-labelledby="meet-q" className="mx-auto w-full max-w-xl rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <h2 id="meet-q" className="font-display text-xl font-extrabold text-ink">What do you want to do?</h2>
          <p className="mt-1 text-sm text-ink-soft">Only the times you are free are shared, never what you are busy with.</p>
          <div className="mt-4 grid gap-3">
            <ChoiceCard icon="download" title="Share my free times" description="A calendar image of only your free hours, ready for the group chat." onClick={() => setMode('share')} />
            <ChoiceCard icon="users" title="Find a time for the group" description="Paste your teammates’ codes and see when everyone is free." onClick={() => setMode('find')} />
          </div>
        </section>
      ) : null}

      {mode === 'share' ? (
        <section aria-labelledby="share-q" className="mx-auto w-full max-w-3xl space-y-4 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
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
          <FreeWeekPreview share={mine} />
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<Icon name="download" size={16} />}
              onClick={async () => {
                const r = await saveImage(mine, `free-time-${weekStart}.png`);
                setSent(r === 'shared' ? 'Shared.' : r === 'saved' ? 'Image saved. Drop it in your group chat.' : 'Couldn’t make the image; try the PDF.');
              }}
            >
              Share image
            </Button>
            <Button
              variant="secondary"
              icon={<Icon name="copy" size={16} />}
              onClick={async () => setSent((await copyImage(mine)) ? 'Copied. Paste it straight into a chat.' : 'This browser can’t copy images; use Share image.')}
            >
              Copy image
            </Button>
            <Button variant="ghost" onClick={() => downloadPdf(sharePdf(mine), `free-times-${weekStart}.pdf`)}>
              PDF instead
            </Button>
          </div>
          {sent ? <p role="status" className="text-sm font-semibold text-ok">{sent}</p> : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-ink-soft">Free times as text</summary>
            <ul aria-label="Your free times by day" className="mt-2 divide-y divide-line overflow-hidden rounded-card border border-line">
              {mine.days.map((windows, i) => (
                <li key={i} className="flex gap-3 px-3 py-2">
                  <span className="w-16 shrink-0 font-bold text-ink">{DateTime.fromISO(weekStart).plus({ days: i }).toFormat('ccc d', { locale: 'en-US' })}</span>
                  <span className="nums text-ink-soft">{windows.length === 0 ? 'Not free' : windows.map(([s, e]) => `${clock(s)} to ${clock(e)}`).join(', ')}</span>
                </li>
              ))}
            </ul>
          </details>
          <p className="text-xs text-ink-muted">Anyone can read the image or PDF, with or without Juggle. Times are 8 am to 10 pm in {tz.replace(/_/g, ' ')}. Classes, shifts and personal time all look the same: not free.</p>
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
