import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Jot } from '../mascot/Jot';
import { useEntitlement } from '../../lib/entitlement';
import { LockedJot } from '../plan/LockedJot';
import { JotLauncher } from '../mascot/JotLauncher';
import { Icon } from '../ui';
import { Waveform } from './Waveform';
import { aiChat } from '../../lib/api';
import { fromAi, overridesSleep, keepAsking, planParts, planText } from './aiActions';
import { runnable, withCalendar } from './calendarOps';
import { actionOf, canTalkLive, LiveCancelled, startLive, type LiveSession } from './liveVoice';
import { canListen, listen } from './voice';
import { clearSpotlight, screenText } from './spotlight';
import { EMPTY_MEMORY, GREETING, currentPrompt, instant, reply, tap, tasksMentioned, type Change, type Context, type Effect, type Message, type Reply, type Turn } from './chatModel';

/** Short answers to a question on screen are handled here at once, without the AI. */
const QUICK = /^(yes|y|yeah|yep|ok|okay|sure|no|nope|nah|not now|not yet|never ?mind|confirm|do it|go ahead)[.! ]*$/i;

type Line = Message & { from: 'juggle' | 'me'; /** Still being spoken. */ live?: boolean };

const IDEAS = ['What should I do first?', 'What doesn’t fit?'];

/** The plan, everything else Juggle knows, and what the open screen shows, for the AI. */
const planNow = (memory: Parameters<typeof planParts>[0], ctx: Context) => planParts(memory, ctx, screenText());

/** Lines of conversation the AI reads with each message, and roughly how much text of them at most. */
const TALK_LINES = 16;
const TALK_CHARS = 6_000;

/**
 * The newest lines of the conversation, at most TALK_LINES of them and about TALK_CHARS characters, so
 * a few pasted long messages aren't sent again with every turn after them. The plan data already
 * carries what was agreed, and the newest line always goes.
 */
function recentTalk(lines: { from: 'me' | 'juggle'; text: string; lines?: string[] }[]) {
  const out: { from: 'me' | 'juggle'; text: string }[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0 && out.length < TALK_LINES; i--) {
    const l = lines[i];
    if (!l.text) continue;
    const text = [l.text, ...(l.lines ?? [])].join(' ').slice(0, 1000);
    if (out.length && size + text.length > TALK_CHARS) break;
    size += text.length;
    out.unshift({ from: l.from, text });
  }
  return out;
}

// Memoised: while a voice call streams captions, only the line being spoken changes.
const Bubble = memo(function Bubble({ line, onLink }: { line: Line; onLink?: (to: string) => void }) {
  const mine = line.from === 'me';
  if (!line.text && line.link) {
    return (
      <div className="flex justify-start">
        <button type="button" onClick={() => onLink?.(line.link!.to)} className="flex min-h-10 items-center gap-1.5 rounded-full border border-brand-700 bg-paper-raised px-3.5 text-sm font-bold text-brand-800 hover:bg-brand-50">
          {line.link.label}
          <Icon name="arrow-right" size={14} />
        </button>
      </div>
    );
  }
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-[18px] px-3.5 py-2 text-sm break-words ${mine ? 'rounded-br-[6px] bg-brand-700 text-white' : 'rounded-bl-[6px] bg-paper-sunk text-ink'}`}>
        <span className="sr-only">{mine ? 'You: ' : 'Jot: '}</span>
        <p>{line.text}</p>
        {line.link ? (
          <button type="button" onClick={() => onLink?.(line.link!.to)} className="mt-2 flex min-h-10 items-center gap-1.5 rounded-full border border-brand-700 bg-paper-raised px-3.5 text-sm font-bold text-brand-800 hover:bg-brand-50">
            {line.link.label}
            <Icon name="arrow-right" size={14} />
          </button>
        ) : null}
        {line.lines?.length ? (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
            {line.lines.map((l, i) => (
              <li key={`${i}:${l}`}>{l}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
});

interface ChatProps {
  /** Null until the plan has been worked out (it is, once the chat is first opened). */
  context: Context | null;
  /** On a screen where the chat isn't useful: nothing shows, but the conversation is kept. */
  hidden?: boolean;
  /** The chat was opened before the plan was worked out. */
  onWake: () => void;
  onEffect: (effect: Effect) => void;
  onByHand: () => void;
  /** Show the "Something taking your time?" bubble until the chat is first opened. */
  nudge?: boolean;
  /** Sit higher on phones, above a screen's own floating button. */
  lift?: boolean;
  /** Something the student did outside the chat (kept or went back on a change), so the conversation knows. */
  /** `speak`: said aloud in a call rather than added to the chat. */
  notice?: { id: number; text: string; lines?: string[]; speak?: boolean } | null;
  /** The change the chat is asking about, so the calendar can show it first (null when none). */
  onPreview?: (change: Change | null) => void;
}

/** A pop-up sheet is open: the chat steps aside so it never sits on top of one. */
function useModalOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      setOpen(!!document.querySelector('[aria-modal="true"]'));
    };
    const watch = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(check);
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] });
    check();
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return open;
}

/** How far above the captions the frosted glass takes to fade out. */
const FADE_PX = 64;

/** The docked chat's width, in rem; the page leaves this much room for it (Layout, --chat-dock). */
const DOCK_REM = 24;

/** A screen wide enough to keep the chat beside the page rather than over it. */
function useWide(): boolean {
  const query = '(min-width: 1280px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const corner = (lift?: boolean) =>
  `fixed right-3 z-[460] flex flex-col items-end gap-2 lg:right-6 lg:bottom-12 ${lift ? 'bottom-[calc(env(safe-area-inset-bottom)+140px)]' : 'bottom-[calc(env(safe-area-inset-bottom)+76px)]'}`;

/**
 * A chat in the bottom corner of every planning screen. The student types or talks about what is
 * going on; Juggle asks for what is missing, then walks through clashes, extra time and the calendar
 * one question at a time.
 */
export function RescueChat(props: ChatProps) {
  const [asked, setAsked] = useState(false);
  const [voiceRequested, setVoiceRequested] = useState(false);
  const { status, ai, voice: voiceAllowed } = useEntitlement();
  // Free accounts and the demo: Jot says hello, but there is no chat and no voice.
  if (status !== 'loading' && !ai) return props.hidden ? null : <LockedJot className={corner(props.lift)} />;
  if (props.context) return <ChatPanel {...props} context={props.context} startOpen={asked} startVoice={voiceRequested} onVoiceStarted={() => setVoiceRequested(false)} />;
  if (props.hidden) return null;
  return createPortal(
    <div data-jot-corner className={corner(props.lift)}>
      {voiceAllowed && canTalkLive() ? (
        <button
          type="button"
          aria-label="Start voice chat with Juggle"
          title="Start voice chat"
          disabled={asked}
          onClick={() => {
            setAsked(true);
            setVoiceRequested(true);
            setTimeout(props.onWake, 0);
          }}
          className="grid size-12 place-items-center rounded-full border border-line bg-paper-raised text-brand-800 shadow-float transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:opacity-60"
        >
          <Icon name="mic" size={21} />
        </button>
      ) : null}
      <JotLauncher
        label={asked ? 'Opening chat' : 'Open chat'}
        busy={asked}
        onOpen={() => {
          setAsked(true);
          // Let the button show it's working before the plan is worked out.
          setTimeout(props.onWake, 0);
        }}
      />
    </div>,
    document.body,
  );
}

function ChatPanel({ context: planContext, hidden, onEffect: applyEffect, onByHand, nudge, lift, notice, onPreview, startOpen, startVoice, onVoiceStarted }: ChatProps & { context: Context; startOpen: boolean; startVoice?: boolean; onVoiceStarted?: () => void }) {
  const navigate = useNavigate();
  const { left, plan, voice: voiceAllowed } = useEntitlement();
  const credits = plan === 'free' ? null : left;
  const covered = useModalOpen();
  const context = useMemo(() => withCalendar(planContext), [planContext]);
  // A call keeps the functions it started with, so changes go through the newest one: the one that
  // sees the calendar as it is now, not as it was when the call began.
  const applyRef = useRef(applyEffect);
  applyRef.current = applyEffect;
  const onEffect = (effect: Effect) => applyRef.current(runnable(effect));
  const [open, setOpen] = useState(startOpen);
  const [seen, setSeen] = useState(startOpen);
  const [memory, setMemory] = useState(EMPTY_MEMORY);
  const [history, setHistory] = useState<Line[]>([{ ...GREETING, from: 'juggle' }]);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  /** Jot hops for a moment when something was done. */
  const [cheering, setCheering] = useState(false);
  const cheerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (cheerTimer.current) clearTimeout(cheerTimer.current);
  }, []);
  function cheer() {
    setCheering(true);
    if (cheerTimer.current) clearTimeout(cheerTimer.current);
    cheerTimer.current = setTimeout(() => setCheering(false), 2200);
  }
  /** Whether the AI answered last time; it is tried again on every message. */
  const [aiOn, setAiOn] = useState(true);
  const told = useRef(false);
  /** A live voice conversation with Gemini. */
  const [voice, setVoice] = useState<'off' | 'connecting' | 'listening' | 'speaking'>('off');
  const voiceRef = useRef(voice);
  /** During a call the chat folds into captions, so nothing covers the screen; the full chat is a tap away. */
  const [full, setFull] = useState(false);
  const [captionsHidden, setCaptionsHidden] = useState(false);
  const captionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captions = voice !== 'off' && !full;
  const wide = useWide();
  const live = useRef<LiveSession | null>(null);
  /** A call that is still starting; aborting it lets go of the microphone once it is reached. */
  const starting = useRef<AbortController | null>(null);
  const heard = useRef('');
  /** What had been said when a call last left a question waiting. */
  const raised = useRef<string | null>(null);
  /** What the student is saying right now, until Juggle starts answering. */
  const utterance = useRef('');
  /** A plan update for the voice call, waiting so that changes close together go as one. */
  const tellTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Dictation: speak one message into the text box. */
  const [hearing, setHearing] = useState(false);
  const [micProblem, setMicProblem] = useState<string | null>(null);
  const stopListening = useRef<() => void>(() => {});
  const latest = useRef({ memory, context });
  latest.current = { memory, context };
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const prompt = useMemo(() => currentPrompt(memory, context), [memory, context]);
  const promptLine = useMemo<Line | null>(() => (prompt?.text ? { ...prompt, from: 'juggle' } : null), [prompt]);
  const openLink = useCallback((to: string) => { void navigate(to); }, [navigate]);
  const waiting = !!prompt && prompt.kind !== 'idle' && prompt.kind !== 'edited';

  function clearCaptionTimer() {
    if (captionTimer.current) clearTimeout(captionTimer.current);
    captionTimer.current = null;
  }

  function showCaptionActivity() {
    setCaptionsHidden(false);
    clearCaptionTimer();
    if (voiceRef.current === 'listening') {
      captionTimer.current = setTimeout(() => {
        setCaptionsHidden(true);
        captionTimer.current = null;
      }, 5000);
    }
  }

  useEffect(() => () => clearCaptionTimer(), []);

  // A change waiting for a yes is shown on the calendar first.
  const asking = prompt?.change ? JSON.stringify(prompt.change) : '';
  useEffect(() => {
    onPreview?.(asking ? (JSON.parse(asking) as Change) : null);
  }, [asking]); // eslint-disable-line react-hooks/exhaustive-deps

  // What the student did outside the chat joins the conversation, so Juggle (and the AI) know it.
  useEffect(() => {
    if (!notice) return;
    // Where study went is already listed with the saved change: in a call it is also said aloud.
    if (!notice.speak) setHistory((h) => [...h, { from: 'juggle', text: notice.text }]);
    else live.current?.type(`From the app, not said by the student. Study moved: ${notice.lines?.join(' ')} Tell the student briefly where they went, old day and time then new: at most three, then that the rest are marked on the calendar. Always name anything that came off.`);
  }, [notice?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a wide screen the open chat is a column at the right edge, and the page makes room for it.
  const docked = open && !captions && wide;
  useEffect(() => {
    document.documentElement.style.setProperty('--chat-dock', docked ? `${DOCK_REM}rem` : '0px');
    return () => document.documentElement.style.setProperty('--chat-dock', '0px');
  }, [docked]);

  // During a call the page leaves room under itself for the captions and dock.
  const calling = open && captions && !hidden && !covered;
  const callBox = useRef<HTMLDivElement>(null);
  const [callHeight, setCallHeight] = useState(0);
  useEffect(() => {
    const el = callBox.current;
    if (!calling || !el) {
      setCallHeight(0);
      return;
    }
    const measure = () => setCallHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [calling]);
  useEffect(() => {
    document.documentElement.style.setProperty('--call-space', `${callHeight}px`);
    return () => document.documentElement.style.setProperty('--call-space', '0px');
  }, [callHeight]);

  // Keep the newest message in view.
  useEffect(() => {
    if (open && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [open, history, prompt?.text, prompt?.lines.length]);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);

  /** Ends a voice call, or one that is still starting. */
  function endCall() {
    clearCaptionTimer();
    clearTimeout(tellTimer.current);
    tellTimer.current = undefined;
    starting.current?.abort();
    starting.current = null;
    const session = live.current;
    live.current = null;
    session?.stop();
    voiceRef.current = 'off';
    setVoice('off');
    setCaptionsHidden(false);
    setHistory((h) => (h.some((l) => l.live) ? h.map((l) => (l.live ? { ...l, live: false } : l)) : h));
  }

  function close() {
    quiet();
    endCall();
    setOpen(false);
    setTimeout(() => launcher.current?.focus({ preventScroll: true }), 0);
  }

  /** Records what was asked and answered, then makes the changes to the plan. */
  function take(said: string | null, next: Turn) {
    const { memory: before, context: ctx } = latest.current;
    const asked = currentPrompt(before, ctx);
    // A question stays on screen after a side answer; once it is dealt with it joins the history.
    const moved = next.effects.length > 0 || next.memory !== before;
    setHistory((h) => [
      ...h,
      // The "anything else?" line is only a status, so it isn't kept.
      // An offered time that was passed over isn't repeated after the new request.
      ...(asked && asked.kind !== 'idle' && asked.text && moved && !(asked.kind === 'offer' && said === null) ? [{ from: 'juggle' as const, text: asked.text, lines: asked.lines }] : []),
      ...(said === null ? [] : [{ from: 'me' as const, text: said }]),
      ...next.say.map((m) => ({ ...m, from: 'juggle' as const })),
    ]);
    if (next.effects.length > 0) cheer();
    setMemory(next.memory);
    // Several voice calls can arrive at once; each must see the one before.
    latest.current = { ...latest.current, memory: next.memory };
    for (const effect of next.effects) {
      onEffect(effect);
      if (effect.type === 'showRoom' || effect.type === 'openCalendar') close();
      // On a phone the open chat covers the screen being shown: fold it away (a call keeps going).
      if (effect.type === 'show' && window.innerWidth < 640) setOpen(false);
    }
  }

  /** "It's for CPSC 399": the app picks the work itself when a session is waiting for it. */
  function pickedWork(said: string): boolean {
    const { memory: now, context: ctx } = latest.current;
    if (!now.studying || now.studying.taskId) return false;
    const found = tasksMentioned(said.toLowerCase(), ctx);
    if (found.length !== 1) return false;
    take(null, tap(`task:${found[0].id}`, now, ctx));
    return true;
  }

  /** Saying something new after the plan was saved moves on from "it's on your calendar". */
  function moveOn() {
    if (!latest.current.context.applied) return;
    onEffect({ type: 'resume' });
    latest.current = { ...latest.current, context: { ...latest.current.context, applied: false } };
  }

  async function submit(raw: string) {
    const said = raw.trim();
    if (!said || thinking) return;
    setText('');
    moveOn();
    clearSpotlight();
    if (latest.current.memory.studying && !latest.current.memory.studying.taskId && tasksMentioned(said.toLowerCase(), latest.current.context).length === 1) {
      setHistory((h) => [...h, { from: 'me', text: said }]);
      pickedWork(said);
      return;
    }
    if (live.current) {
      // In a voice conversation, typing goes into the same conversation.
      setHistory((h) => [...h, { from: 'me', text: said }]);
      heard.current += ` ${said}`;
      live.current.type(said);
      return;
    }
    if (waiting && QUICK.test(said)) {
      take(said, reply(said, memory, context));
      return;
    }
    if (overridesSleep(said, memory)) {
      take(said, tap('yes', memory, context));
      return;
    }
    // A plain calendar command is done at once.
    const done = instant(said, memory, context);
    if (done) {
      take(said, done);
      return;
    }
    setHistory((h) => [...h, { from: 'me', text: said }]);
    setThinking(true);
    const talk = recentTalk([...history, { from: 'me' as const, text: said }]);
    const typed = [...history.filter((l) => l.from === 'me').map((l) => l.text), said].join('\n');
    let answer: Awaited<ReturnType<typeof aiChat>> | null = null;
    try {
      answer = await aiChat({ today: context.today, state: planText(planNow(memory, context)), messages: talk });
    } catch {
      answer = null;
    }
    setThinking(false);
    const { memory: now, context: ctx } = latest.current;
    if (answer?.reply) {
      setAiOn(true);
      const turn = fromAi(answer.reply, answer.actions, typed, now, ctx);
      // When the app is about to ask "Shall I add it?", the AI asking the same is one question too many.
      const asks = currentPrompt(turn.memory, ctx);
      // Only for a change it is about to ask about: "Could you say that again?" has to get through.
      if (answer.actions.length && asks && !['idle', 'edited', 'applied'].includes(asks.kind)) turn.say = turn.say.filter((m, i) => i > 0 || !/\?\s*$/.test(m.text));
      take(null, turn);
      return;
    }
    // No answer (not set up, offline or slow): the built-in replies answer this one; the AI is tried again next time.
    const fallback = reply(said, now, ctx);
    if (!told.current) fallback.say.unshift({ text: 'The AI didn’t answer in time, so this reply is a simple one.' });
    told.current = true;
    setAiOn(false);
    take(null, fallback);
  }

  function send(e: FormEvent) {
    e.preventDefault();
    void submit(text);
  }

  function quiet() {
    stopListening.current();
    stopListening.current = () => {};
    setHearing(false);
  }

  /** Dictation: listens once and puts the words in the box to send. */
  function hear() {
    setMicProblem(null);
    setHearing(true);
    stopListening.current = listen(setText, (words, problem) => {
      setHearing(false);
      if (problem) setMicProblem(problem);
      if (words) void submit(words);
    });
  }

  /** Adds spoken words to the line being spoken, or starts a new line. */
  function words(from: 'me' | 'juggle', chunk: string) {
    if (from === 'me') {
      // Each thing they say is its own line, so a request is checked against its own words.
      if (!utterance.current && heard.current) heard.current += '\n';
      heard.current += chunk;
      utterance.current += chunk;
    } else if (utterance.current) {
      // The student finished speaking.
      pickedWork(utterance.current);
      utterance.current = '';
    }
    setHistory((h) => {
      const last = h.at(-1);
      // Captions come in pieces; a new sentence needs its space back.
      const join = last && /[.?!,]$/.test(last.text) && /^[^\s.,?!]/.test(chunk) ? ' ' : '';
      if (last?.live && last.from === from) return [...h.slice(0, -1), { ...last, text: `${last.text}${join}${chunk}` }];
      return [...h.map((l) => (l.live ? { ...l, live: false } : l)), { from, text: chunk.trimStart(), live: true }];
    });
  }

  /** Gemini asked for something: check it exactly as a typed request, and tell it what happened. */
  function call(name: string, args: Record<string, unknown>): string {
    const action = actionOf(name, args);
    const { memory: before, context: ctx } = latest.current;
    if (!action) return 'Not available.';
    let turn: Turn;
    if (action.type === 'answer') {
      const asked = currentPrompt(before, ctx);
      if (!asked || asked.kind === 'idle') return 'Nothing was changed: the app has no question waiting. Say nothing changed and ask what they would like changed.';
      // "Other" is the alternative on screen: keeping the other thing, or adding without Juggle's extra steps.
      const other = asked.replies.some((r) => r.id === 'swap') ? 'swap' : asked.replies.some((r) => r.id === 'plain') ? 'plain' : null;
      const id = action.answer === 'no' ? (asked.replies.find((r) => r.id === 'no') ? 'no' : 'yes') : action.answer === 'other' ? (other ?? 'swap') : 'yes';
      if (id === 'swap' && !other) return 'That alternative isn’t allowed here: a must always stays. Tell the student.';
      turn = tap(id, before, ctx);
    } else {
      moveOn();
      turn = fromAi('', [action], heard.current, latest.current.memory, latest.current.context);
      // Nothing new said since the question was raised: this call is part of the same request.
      if (raised.current === heard.current) turn = keepAsking(before, turn);
    }
    if (turn.memory.offer) raised.current = heard.current;
    take(null, turn);
    const left = turn.say.find((m) => m.text === 'I left this out:');
    const next = currentPrompt(turn.memory, ctx);
    const asking = next && next.kind !== 'idle' && next.kind !== 'applied' && next.kind !== 'edited' ? `The app now asks the student: "${next.text} ${next.lines.join('. ')}". Ask that in one short sentence and wait for the answer.` : '';
    if (action.type === 'open_page') {
      const shown = turn.effects.find((e) => e.type === 'show');
      if (!shown) return 'That screen doesn’t exist; stay where you are.';
      return shown.focus.length
        ? 'The screen is open with what you named highlighted. In one short sentence, answer what the student asked, from the plan data and the last result; if they only asked to see it, say it is highlighted. Then wait.'
        : 'The requested screen opened. Reply only “Opened.”, then wait for the student. Do not explain the page or ask another question.';
    }
    if (left) return [`Not done: ${left.lines?.join('; ')}. Ask the student to say it again with the day and times.`, asking].filter(Boolean).join(' ');
    // Only ever what really happened: the app's own words, or that nothing changed.
    const said = turn.say.map((m) => [m.text, ...(m.lines ?? [])].join(' ')).join(' ').trim();
    if (asking) return [said, asking].filter(Boolean).join(' ');
    if (action.type === 'undo' && turn.effects.length) return 'Done by the app: undone. Say only “Undone.”';
    if (turn.effects.length) {
      const moved = /\bMoved\b|off the calendar/.test(said) ? ' Say each moved item’s old day and time and its new one, and name anything that came off.' : '';
      return `Done by the app: ${said || 'done.'} Tell the student briefly, only what this says.${moved}`;
    }
    return `Nothing was changed. ${said || 'The app could not match that.'} Tell the student that in one short sentence.`;
  }

  async function toggleVoice() {
    if (live.current || starting.current || voice === 'connecting') {
      endCall();
      return;
    }
    setFull(false);
    setCaptionsHidden(false);
    clearCaptionTimer();
    // One tap from the floating call button starts the call and immediately shows captions.
    setOpen(true);
    quiet();
    setMicProblem(null);
    const { memory: now, context: ctx } = latest.current;
    const plan = planNow(now, ctx);
    const attempt = new AbortController();
    starting.current = attempt;
    // Once a call is ended here, anything it still reports is ignored.
    const gone = () => attempt.signal.aborted;
    try {
      const session = await startLive(plan, {
        onWords: (from, chunk) => { if (!gone()) { showCaptionActivity(); words(from, chunk); } },
        onTurnEnd: (from) => { if (!gone()) setHistory((h) => h.map((l) => (l.live && l.from === from ? { ...l, live: false } : l))); },
        onCall: (name, args) => (gone() ? 'The call has ended.' : call(name, args)),
        onState: (state, problem) => {
          if (gone()) return;
          if (state === 'closed') {
            live.current = null;
            clearCaptionTimer();
            voiceRef.current = 'off';
            setVoice('off');
            setHistory((h) => h.map((l) => (l.live ? { ...l, live: false } : l)));
            if (problem) setMicProblem(problem);
          } else {
            voiceRef.current = state;
            setVoice(state);
            if (state === 'listening') showCaptionActivity();
            else clearCaptionTimer();
          }
        },
      }, attempt.signal);
      if (starting.current === attempt) starting.current = null;
      if (gone()) session.stop();
      else live.current = session;
    } catch (err) {
      if (starting.current === attempt) starting.current = null;
      if (gone() || err instanceof LiveCancelled) return;
      live.current = null;
      setVoice('off');
      setMicProblem(err instanceof Error ? err.message : 'Voice isn’t available right now.');
    }
  }

  useEffect(() => {
    if (!startVoice) return;
    // A tick later, so React's mount check (which unmounts once) can't end the call as it starts.
    const id = setTimeout(() => {
      onVoiceStarted?.();
      void toggleVoice();
    }, 0);
    return () => clearTimeout(id);
  }, [startVoice]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Tells Gemini how the plan stands, `ms` from now; whatever else changes meanwhile goes in the same
   * update. `redraw` waits for a new screen to draw, even if an update was already waiting, so a page
   * change sends one update with the new screen's text instead of one before it draws and one after.
   */
  function tellLater(ms: number, redraw: boolean) {
    if (!live.current || (tellTimer.current !== undefined && !redraw)) return;
    clearTimeout(tellTimer.current);
    tellTimer.current = setTimeout(() => {
      tellTimer.current = undefined;
      live.current?.update(planNow(latest.current.memory, latest.current.context));
    }, ms);
  }
  // A new screen has drawn: tell Gemini what is on it now.
  useEffect(() => tellLater(1200, true), [context.path]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep Gemini up to date as the plan changes (only what changed is sent, see liveVoice.ts).
  useEffect(() => tellLater(250, false), [memory, context]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { quiet(); endCall(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving for a screen without the chat ends a call and folds the chat away.
  useEffect(() => {
    if (!hidden) return;
    quiet();
    endCall();
    setOpen(false);
  }, [hidden]);

  const press = (r: Reply) => take(r.label, tap(r.id, memory, context));

  const chip = 'min-h-10 rounded-full border border-brand-700 bg-paper-raised px-3.5 text-sm font-bold text-brand-800 hover:bg-brand-50';

  if (hidden || covered) return null;
  if (calling) {
    // Captions run across the width like a chat, Juggle on the left and you on the right, over one
    // dock with the sound wave. Frosted glass behind them keeps the page's own words from showing
    // through, and the page leaves room below so anything can be scrolled clear.
    const asked = prompt && prompt.kind !== 'idle' ? prompt : null;
    const lines = history.filter((l) => l.text && l.text !== asked?.text).slice(-2);
    const spoken = (key: string, from: 'me' | 'juggle', said: string, detail?: string[]) => (
      <div key={key} className={`flex ${from === 'me' ? 'justify-end' : 'justify-start'}`}>
        <p className={`juggle-caption max-w-[min(38rem,84%)] text-[17px] leading-snug font-semibold [text-shadow:0_0_12px_var(--color-paper)] sm:text-lg ${from === 'me' ? 'text-right text-brand-800' : 'text-ink'}`}>
          <span className={`mb-0.5 block text-[11px] font-extrabold tracking-[0.14em] uppercase ${from === 'me' ? 'text-ink-muted' : 'text-brand-700'}`}>{from === 'me' ? 'You' : 'Juggle'}</span>
          {said}
          {detail?.length ? <span className="mt-1 block text-sm font-medium text-ink-soft">{detail.slice(0, 3).join(' · ')}{detail.length > 3 ? ' …' : ''}</span> : null}
        </p>
      </div>
    );
    return createPortal(
      <>
        {/* Under the voice glow (z 455), so the light plays over the glass. Solid up to the first
            caption, fading out above it. */}
        <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 bottom-0 z-[454] backdrop-blur-xl transition-opacity duration-500 motion-reduce:transition-none ${captionsHidden ? 'opacity-0' : 'opacity-100'}`} style={{ height: callHeight + FADE_PX, background: `linear-gradient(to top, color-mix(in srgb, var(--color-paper) 94%, transparent), color-mix(in srgb, var(--color-paper) 88%, transparent) calc(100% - ${FADE_PX}px), transparent)`, maskImage: `linear-gradient(to top, black calc(100% - ${FADE_PX}px), transparent)` }} />
        <div ref={callBox} role="region" aria-label="Call with Juggle" className="pointer-events-none fixed inset-x-0 bottom-0 z-[460] px-5 pb-[calc(env(safe-area-inset-bottom)+76px)] sm:px-8 lg:pr-12 lg:pb-5 lg:pl-[calc(72px+3rem)] xl:pl-[calc(16rem+3rem)]">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3">
            {!captionsHidden ? (
              <div role="log" aria-live="polite" className="flex max-h-[38dvh] w-full flex-col justify-end gap-3 overflow-hidden">
                {lines.map((l, i) => spoken(`${history.length}:${i}`, l.from, l.text, l.lines))}
                {asked?.text ? spoken('asked', 'juggle', asked.text) : null}
              </div>
            ) : null}
            {!captionsHidden && asked?.replies.length ? (
              <div className="pointer-events-auto flex w-full flex-wrap gap-2">
                {asked.replies.map((r) => (
                  <button key={r.id} type="button" onClick={() => press(r)} className={`${chip} shadow-float`}>{r.label}</button>
                ))}
              </div>
            ) : null}
            <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-full border border-white/15 bg-[#15172e]/95 py-2 pr-2 pl-5 text-white shadow-float backdrop-blur-xl">
              <div className="min-w-0 flex-1">
                <p role="status" className="text-center text-xs font-bold">{voice === 'connecting' ? 'Connecting…' : voice === 'speaking' ? 'Jot is talking' : 'Listening'}</p>
                <Waveform className="block h-7 w-full" />
              </div>
              <button type="button" aria-label="Show chat" title="Show chat" onClick={() => setFull(true)} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12 hover:bg-white/22 focus-visible:outline-2 focus-visible:outline-white"><Icon name="message" size={17} /></button>
              <button type="button" onClick={() => void toggleVoice()} className="min-h-11 shrink-0 rounded-full bg-brand-700 px-4 text-sm font-bold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-white">End call</button>
            </div>
          </div>
        </div>
      </>,
      document.body,
    );
  }
  // On <body>, so an animated page around it can't move a fixed panel.
  return createPortal(
    <div data-jot-corner className={docked ? 'fixed inset-y-0 right-0 z-[460] flex' : corner(lift)}>
      {open ? (
        <section
          role="dialog"
          aria-label="Chat with Juggle"
          onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
          className={docked ? 'flex h-dvh w-[24rem] flex-col overflow-hidden border-l border-line bg-paper-raised shadow-[-8px_0_24px_-16px_rgb(58_55_96/0.35)]' : 'flex h-[min(34rem,calc(100dvh-10rem))] w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-panel border border-line bg-paper-raised shadow-float sm:w-[24rem]'}
        >
          <header className="flex items-center justify-between gap-2 bg-brand-700 py-1.5 pr-1.5 pl-2.5 text-white">
            <span className="-my-1 grid size-11 shrink-0 place-items-center rounded-full bg-white">
              <Jot size={38} mood={voice === 'speaking' ? 'talk' : voice === 'listening' || hearing ? 'listen' : thinking || voice === 'connecting' ? 'think' : cheering ? 'happy' : history.length === 1 ? 'wave' : 'idle'} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-extrabold">Jot</h2>
              <p className="text-xs text-white/80">
                {voice === 'connecting' ? 'Connecting…' : voice === 'listening' ? 'Listening. Just talk.' : voice === 'speaking' ? 'Speaking. Talk to interrupt.' : hearing ? 'Listening…' : !aiOn ? 'Simple replies right now' : credits === null ? 'Here to help · Undo anytime' : `${credits} credits left · Undo anytime`}
              </p>
            </div>
            {voiceAllowed && canTalkLive() ? (
              <button type="button" aria-pressed={voice !== 'off'} onClick={() => void toggleVoice()} className={`ml-auto flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-white ${voice !== 'off' ? 'bg-white text-brand-800' : 'bg-white/15 text-white hover:bg-white/25'}`}>
                {voice === 'speaking' || voice === 'listening' ? <span aria-hidden="true" className={`size-2 rounded-full ${voice === 'speaking' ? 'animate-pulse bg-brand-700' : 'bg-ok'} motion-reduce:animate-none`} /> : <Icon name="mic" size={15} />}
                {voice === 'off' ? 'Talk' : voice === 'connecting' ? 'Starting…' : 'End call'}
              </button>
            ) : null}
            {voice !== 'off' ? (
              <button type="button" onClick={() => setFull(false)} className="flex min-h-10 items-center rounded-full bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white">Captions</button>
            ) : null}
            <button type="button" aria-label="Close chat" onClick={close} className="grid size-11 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
              <Icon name="x" size={18} />
            </button>
          </header>

          <div ref={box} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3" data-lenis-prevent>
            {history.length === 1 ? (
              <div className="flex justify-center pt-2 pb-1">
                <Jot size={104} mood={thinking ? 'think' : 'wave'} className="jot-arrive" />
              </div>
            ) : null}
            {history.map((line, i) => (
              <Bubble key={i} line={line} onLink={openLink} />
            ))}
            {thinking ? (
              <div className="flex" aria-label="Jot is typing">
                <div className="flex gap-1 rounded-[18px] rounded-bl-[6px] bg-paper-sunk px-4 py-3">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-2 animate-bounce rounded-full bg-ink-muted motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </div>
              </div>
            ) : promptLine ? (
              <Bubble line={promptLine} />
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {thinking ? null : prompt?.replies.map((r) => (
                <button key={r.id} type="button" onClick={() => press(r)} className={chip}>{r.label}</button>
              ))}
              {!prompt && !thinking
                ? IDEAS.map((idea) => (
                    <button key={idea} type="button" onClick={() => take(idea, reply(idea, memory, context))} className={chip}>{idea}</button>
                  ))
                : null}
            </div>
          </div>

          {voice !== 'off' ? <Waveform className="mx-3 mb-1 block h-8 shrink-0 rounded-full bg-[#15172e] px-4" /> : null}
          {micProblem ? <p role="alert" className="border-t border-line bg-highlight-soft px-3 py-2 text-xs font-bold text-ink">{micProblem}</p> : null}
          <form onSubmit={send} className="flex items-center gap-2 border-t border-line p-2">
            <button type="button" aria-label="Add by hand" title="Add by hand" onClick={onByHand} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-paper-sunk">
              <Icon name="plus" size={18} />
            </button>
            <input
              ref={field}
              aria-label="Message"
              maxLength={1000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={voice !== 'off' ? 'Talk, or type here' : hearing ? 'Listening…' : 'Type or tap the mic'}
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-paper-raised px-4 text-base text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-brand-700"
            />
            {canListen() && voice === 'off' ? (
              <button
                type="button"
                aria-label={hearing ? 'Stop listening' : 'Talk'}
                aria-pressed={hearing}
                onClick={() => (hearing ? quiet() : hear())}
                className={`relative grid size-11 shrink-0 place-items-center rounded-full ${hearing ? 'bg-today text-ink' : 'text-ink-muted hover:bg-paper-sunk'}`}
              >
                {hearing ? <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-today/60 motion-reduce:animate-none" /> : null}
                <Icon name="mic" size={18} className="relative" />
              </button>
            ) : null}
            <button type="submit" aria-label="Send" disabled={!text.trim() || thinking} className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-700 text-white disabled:opacity-40">
              <Icon name="arrow-right" size={18} />
            </button>
          </form>
        </section>
      ) : (
        <>
          {voiceAllowed && canTalkLive() ? (
            <button
              type="button"
              aria-label="Start voice chat with Juggle"
              title="Start voice chat"
              onClick={() => void toggleVoice()}
              className="grid size-12 place-items-center rounded-full border border-brand-700 bg-paper-raised text-brand-800 shadow-float hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <Icon name="mic" size={21} />
            </button>
          ) : null}
          <JotLauncher
            buttonRef={launcher}
            label={waiting ? 'Open chat, one question waiting' : 'Open chat'}
            waiting={waiting}
            nudge={nudge && !seen ? 'Something taking your time?' : null}
            onOpen={() => {
              setOpen(true);
              setSeen(true);
            }}
          />
        </>
      )}
    </div>,
    document.body,
  );
}
