import { useRef, useState, type FormEvent } from 'react';
import { readPhrase } from '../../logic/phrase';
import { todayIso } from '../../lib/format';
import type { ChangeEvent, PlannerInput } from '../../types';
import { Button, Icon } from '../ui';
import { jobLabels, tzOf } from './weekModel';

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

const recognitionCtor = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/**
 * Type or say a change ("Dentist tomorrow at 3pm"). It opens the usual form filled in, so nothing
 * changes until the student looks it over and applies it. Speech uses the browser's own recognition.
 */
export function TellJuggle({ input, onChange }: { input: PlannerInput; onChange: (change: ChangeEvent) => void }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const canSpeak = typeof window !== 'undefined' && recognitionCtor() !== null;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const read = readPhrase(text, { today: todayIso(tzOf(input)), zone: tzOf(input), jobs: jobLabels(input) });
    if (!read.ok) return setProblem(read.reason);
    setProblem(null);
    setText('');
    onChange(read.change);
  }

  function speak() {
    if (listening) return rec.current?.stop();
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = 'en-CA';
    r.interimResults = false;
    r.onresult = (ev) => setText(Array.from(ev.results, (res) => res[0].transcript).join(' ').trim());
    r.onend = () => setListening(false);
    r.onerror = () => {
      setListening(false);
      setProblem('I couldn’t hear that. Check the microphone is allowed, or type it instead.');
    };
    rec.current = r;
    setProblem(null);
    setListening(true);
    r.start();
  }

  return (
    <form onSubmit={submit} className="rounded-card border border-line bg-paper-raised p-2.5 shadow-card sm:p-3" aria-label="Tell Juggle">
      <label htmlFor="tell-juggle" className="meta mb-1.5 block text-ink-muted max-sm:sr-only">Tell Juggle what came up</label>
      <div className="flex items-center gap-2">
        <input
          id="tell-juggle"
          type="text"
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          placeholder="Dentist at 3pm"
          className="min-h-11 min-w-0 flex-1 rounded-control border-2 border-line-strong bg-paper-raised px-3 text-ink placeholder:text-ink-muted/70 focus:outline-none focus-visible:border-brand-700"
        />
        {canSpeak ? (
          <Button type="button" variant={listening ? 'primary' : 'secondary'} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Speak instead'} onClick={speak} icon={<Icon name="mic" size={18} />} />
        ) : null}
        <Button
          type="submit"
          aria-label="Review"
          disabled={text.trim() === ''}
          icon={<Icon name="arrow-right" size={16} />}
          className="shrink-0 disabled:bg-paper-sunk disabled:text-ink-muted disabled:opacity-100 disabled:shadow-none max-sm:size-11 max-sm:px-0"
        >
          <span className="max-sm:sr-only">Review</span>
        </Button>
      </div>
      {listening ? <p role="status" className="mt-2 text-sm font-semibold text-brand-800">Listening…</p> : null}
      {problem ? <p role="alert" className="mt-2 text-sm font-medium text-over">{problem}</p> : null}
      <p className="mt-2 text-xs text-ink-muted max-sm:hidden">Works for events and shifts. You check the details before anything changes.</p>
    </form>
  );
}
