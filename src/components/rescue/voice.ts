// Speaking a message into the rescue chat, with the browser's own speech recognition. Nothing extra is
// installed and no audio leaves the browser through Juggle (the browser may use its own service to
// recognise speech). Where the browser can't do it, the chat simply has no microphone button.

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = () => recognitionClass() !== null;

/**
 * Listens until the student pauses. `onWords` gets the words so far as they come; `onDone` gets the
 * finished sentence ('' when nothing was heard). Returns a function that stops listening.
 */
export function listen(onWords: (text: string) => void, onDone: (text: string, problem?: string) => void): () => void {
  const Class = recognitionClass();
  if (!Class) {
    onDone('', 'This browser can’t listen. Try Chrome or Safari.');
    return () => {};
  }
  const rec = new Class();
  rec.lang = navigator.language || 'en-CA';
  rec.interimResults = true;
  rec.continuous = false;
  let final = '';
  let problem: string | undefined;
  let finished = false;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else interim += r[0].transcript;
    }
    onWords(`${final}${interim}`.trim());
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') problem = 'Microphone access is off. Allow it in the browser to talk.';
    else if (e.error !== 'no-speech' && e.error !== 'aborted') problem = 'I couldn’t hear that. Try again.';
  };
  rec.onend = () => {
    if (finished) return;
    finished = true;
    onDone(final.trim(), problem);
  };
  try {
    rec.start();
  } catch {
    onDone('', 'The microphone is busy. Try again.');
  }
  return () => {
    finished = true;
    rec.abort();
  };
}
