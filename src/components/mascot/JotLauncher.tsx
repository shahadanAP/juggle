import { useEffect, useRef, useState, type Ref } from 'react';
import { Icon } from '../ui';
import { Jot } from './Jot';

const MET = 'juggle:metJot';
/** The hello is short: it leaves by itself, or as soon as the student gets on with something else. */
const HELLO_MS = 15_000;

function hasMet(): boolean {
  try {
    return localStorage.getItem(MET) === '1';
  } catch {
    return false;
  }
}

/**
 * Jot in the corner: the button that opens the chat. The first time on a device it waves and says who
 * it is; after that it just keeps the student company.
 */
export function JotLauncher({ label, busy = false, waiting = false, nudge, buttonRef, onOpen }: { label: string; busy?: boolean; waiting?: boolean; nudge?: string | null; buttonRef?: Ref<HTMLButtonElement>; onOpen: () => void }) {
  const [met, setMet] = useState(hasMet);
  const meet = () => {
    setMet(true);
    try {
      localStorage.setItem(MET, '1');
    } catch {
      // Private window: Jot says hello again next time.
    }
  };
  const hello = useRef<HTMLDivElement>(null);
  const greeting = !met && !busy;
  useEffect(() => {
    if (!greeting) return;
    const timer = setTimeout(meet, HELLO_MS);
    const elsewhere = (e: Event) => {
      if (!hello.current?.contains(e.target as Node)) meet();
    };
    document.addEventListener('pointerdown', elsewhere, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', elsewhere, true);
    };
  }, [greeting]);
  const open = () => {
    meet();
    onOpen();
  };
  return (
    <>
      {greeting ? (
        <div ref={hello} role="note" aria-label="Meet Jot" className="jot-hello relative w-[min(17rem,calc(100vw-2rem))] rounded-[20px] rounded-br-[6px] border border-line bg-paper-raised py-3 pr-10 pl-4 shadow-float">
          <p className="text-sm font-extrabold text-ink">Hi, I&apos;m Jot!</p>
          <p className="mt-0.5 text-sm text-ink-soft">I help you juggle classes, work and life. Tell me what came up and I&apos;ll make room for it.</p>
          <button type="button" onClick={open} className="mt-2 min-h-10 rounded-full bg-brand-700 px-4 text-sm font-bold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
            Say hi
          </button>
          <button type="button" aria-label="Close Jot's hello" onClick={meet} className="absolute top-0.5 right-0.5 grid size-10 place-items-center rounded-full text-ink-muted hover:bg-paper-sunk">
            <Icon name="x" size={15} />
          </button>
        </div>
      ) : nudge ? (
        <p aria-hidden="true" className="rounded-[18px] rounded-br-[6px] border border-line bg-paper-raised px-3.5 py-2 text-sm font-bold text-ink shadow-float">{nudge}</p>
      ) : null}
      <button
        ref={buttonRef}
        data-tour="jot"
        type="button"
        aria-label={label}
        title="Chat with Jot"
        aria-busy={busy || undefined}
        onClick={open}
        className="jot-button jot-arrive relative grid size-14 place-items-center sm:size-[72px] rounded-[26px] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 motion-reduce:transition-none"
      >
        <Jot size={72} lively mood={busy ? 'think' : met ? 'idle' : 'wave'} className="h-auto w-full drop-shadow-[0_6px_10px_rgb(58_55_163/0.35)]" />
        {waiting ? <span aria-hidden="true" className="absolute top-1 right-0 grid size-5 place-items-center rounded-full bg-today text-xs font-extrabold text-ink">1</span> : null}
      </button>
    </>
  );
}
