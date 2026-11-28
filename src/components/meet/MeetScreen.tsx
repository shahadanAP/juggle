import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import { commonTimes, freeShare, readShareCode, shareCode, type FreeShare } from '../../logic/meetup';
import { mondayOf } from '../../logic/time';
import { todayIso } from '../../lib/format';
import type { UserState } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Banner, Button, Icon, TextInput } from '../ui';
import { tzOf } from '../week/weekModel';
import { downloadPdf, sharePdf } from './sharePdf';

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
  const [copied, setCopied] = useState(false);
  const [minutes, setMinutes] = useState<30 | 60 | 120>(60);
  const [pasted, setPasted] = useState('');
  const [friends, setFriends] = useState<FreeShare[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const weekStart = DateTime.fromISO(thisMonday).plus({ weeks: next }).toISODate()!;
  const mine = useMemo(() => freeShare(input, weekStart, name || 'Me'), [input, weekStart, name]);
  const findWeek = friends[0]?.weekStart ?? thisMonday;
  const group = useMemo(() => [freeShare(input, findWeek, name || 'Me'), ...friends], [input, findWeek, name, friends]);
  const meetings = useMemo(() => commonTimes(group, minutes).slice(0, 8), [group, minutes]);
  const at = (ms: number) => DateTime.fromMillis(ms, { zone: tz });

  function add() {
    const found = readShareCode(pasted);
    if (!found) return setProblem('That doesn’t look like a Juggle code. Paste the whole line your friend sent.');
    if (friends[0] && friends[0].weekStart !== found.weekStart) return setProblem('That code is for a different week than the others.');
    setFriends((f) => [...f.filter((x) => !(x.name === found.name && x.tz === found.tz)), found]);
    setPasted('');
    setProblem(null);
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
            <Button
              variant="secondary"
              icon={<Icon name="copy" size={16} />}
              onClick={() => {
                void navigator.clipboard?.writeText(shareCode(mine)).then(() => setCopied(true));
                setTimeout(() => setCopied(false), 2500);
              }}
            >
              {copied ? 'Copied' : 'Copy code'}
            </Button>
          </div>
          <p className="text-xs text-ink-muted">Times are 8 am to 10 pm in {tz.replace(/_/g, ' ')}, rounded to 15 minutes. Classes, shifts and personal time all look the same: not free.</p>
        </section>
      ) : null}

      {mode === 'find' ? (
        <section aria-labelledby="find-q" className="mx-auto w-full max-w-xl space-y-4 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="flex items-center justify-between">
            <h2 id="find-q" className="font-display text-xl font-extrabold text-ink">Times everyone is free</h2>
            {back}
          </div>
          <AnswerButtons label="How long a meeting?" options={MINUTES} value={minutes} onAnswer={setMinutes} />
          <div>
            <label htmlFor="codes" className="block text-sm font-semibold text-ink">Paste a teammate’s code</label>
            <textarea id="codes" rows={2} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="JGL1.…" className="mt-1 w-full rounded-control border-2 border-line-strong bg-paper-raised p-3 font-mono text-xs text-ink focus:outline-none focus-visible:border-brand-700" />
            <Button size="sm" className="mt-2" disabled={pasted.trim() === ''} icon={<Icon name="plus" size={16} />} onClick={add}>
              Add them
            </Button>
            {problem ? <p role="alert" className="mt-2 text-sm font-medium text-over">{problem}</p> : null}
          </div>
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
            <Banner tone="info" title="Add at least one teammate">They open “Share my free times” in Juggle and send you the code.</Banner>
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
        </section>
      ) : null}
    </div>
  );
}
