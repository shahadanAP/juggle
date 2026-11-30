// Talking with Gemini by voice, as a live two-way conversation. The server hands out a one-use pass
// (api/ai/voice.ts) that fixes the model, the instructions and the allowed actions; the browser streams
// the microphone to Gemini and plays its spoken answers as they arrive. The student can talk over it.
import type { AiAction } from '../../lib/api';
import { attachVoice } from './voiceLevel';

export interface LiveHandlers {
  /** Words as they are recognised, for the chat: the student's ('me') or Gemini's ('juggle'). */
  onWords: (from: 'me' | 'juggle', text: string) => void;
  /** One side finished speaking. */
  onTurnEnd: (from: 'me' | 'juggle') => void;
  /** Gemini asked the app to do something. Return what happened, in words it can pass on. */
  onCall: (name: string, args: Record<string, unknown>) => string;
  onState: (state: 'connecting' | 'listening' | 'speaking' | 'closed', problem?: string) => void;
}

export interface LiveSession {
  /** Tells Gemini how the plan stands now (not something the student said). */
  update: (planText: string) => void;
  /** Sends typed words into the same conversation. */
  type: (text: string) => void;
  stop: () => void;
}

const MIC_RATE = 16_000;
const SPEAKER_RATE = 24_000;

/** Collects microphone samples in the audio thread and hands them over in small chunks. */
const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.size = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      this.buf.push(new Float32Array(ch));
      this.size += ch.length;
      if (this.size >= 1600) {
        const out = new Float32Array(this.size);
        let at = 0;
        for (const b of this.buf) { out.set(b, at); at += b.length; }
        this.port.postMessage(out, [out.buffer]);
        this.buf = []; this.size = 0;
      }
    }
    return true;
  }
}
registerProcessor('juggle-capture', Capture);`;

const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Float samples at any rate → 16 kHz 16-bit PCM, base64. */
/** How loud (RMS, 0 to 1) and how long the student must speak to talk over Juggle. */
const BARGE_IN_RMS = 0.045;
const BARGE_IN_MS = 350;

function pcm16(samples: Float32Array, fromRate: number): string {
  const ratio = fromRate / MIC_RATE;
  const out = new Int16Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[Math.floor(i * ratio)]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return toBase64(new Uint8Array(out.buffer));
}

/** base64 16-bit PCM → playable samples. */
function samplesOf(data: string): Float32Array {
  const raw = atob(data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 0x8000;
  return out;
}

export const canTalkLive = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined';

/** Thrown when the call was ended (`signal` aborted) before it finished starting. */
export class LiveCancelled extends Error {
  constructor() {
    super('The call was ended before it started.');
    this.name = 'LiveCancelled';
  }
}

/**
 * Starts a live conversation. Throws a plain message the chat can show when it can't. Aborting
 * `signal` while it starts lets go of everything opened so far and throws `LiveCancelled`.
 */
export async function startLive(planText: string, handlers: LiveHandlers, signal?: AbortSignal): Promise<LiveSession> {
  const cancelled = () => signal?.aborted === true;
  handlers.onState('connecting');
  const res = await fetch('/api/ai/voice', { method: 'POST', headers: await (await import('../../lib/api')).authHeaders(), signal }).catch(() => null);
  if (cancelled()) throw new LiveCancelled();
  const pass = res?.ok ? ((await res.json().catch(() => null)) as { token: string; model: string } | null) : null;
  if (cancelled()) throw new LiveCancelled();
  if (!pass?.token) throw new Error('Voice isn’t available right now. You can still type.');

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    if (cancelled()) throw new LiveCancelled();
    throw new Error('Microphone access is off. Allow it in the browser to talk.');
  }
  const releaseMic = () => stream.getTracks().forEach((t) => t.stop());
  if (cancelled()) {
    releaseMic();
    throw new LiveCancelled();
  }

  // Loaded only when someone talks, so the rest of the app stays light.
  let genai: typeof import('@google/genai');
  try {
    genai = await import('@google/genai');
  } catch {
    releaseMic();
    throw new Error('Voice isn’t available right now. You can still type.');
  }
  if (cancelled()) {
    releaseMic();
    throw new LiveCancelled();
  }
  const { GoogleGenAI, Modality } = genai;
  const mic = new AudioContext();
  const speaker = new AudioContext({ sampleRate: SPEAKER_RATE });
  const playing = new Set<AudioBufferSourceNode>();
  // How the call sounds, for the wave and the glow (voiceLevel.ts).
  const meter = speaker.createAnalyser();
  meter.fftSize = 1024;
  meter.smoothingTimeConstant = 0.6;
  meter.connect(speaker.destination);
  const micMeter = mic.createAnalyser();
  micMeter.fftSize = 1024;
  // Set once connected, so a call that never starts leaves no wave behind.
  let detach = () => {};
  let playAt = 0;
  let closed = false;
  let speaking = false;

  const stopPlayback = () => {
    for (const s of playing) s.stop();
    playing.clear();
    playAt = 0;
  };
  const play = (data: string) => {
    const samples = samplesOf(data);
    if (!samples.length) return;
    const buffer = speaker.createBuffer(1, samples.length, SPEAKER_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const source = speaker.createBufferSource();
    source.buffer = buffer;
    source.connect(meter);
    playAt = Math.max(playAt, speaker.currentTime + 0.05);
    source.start(playAt);
    playAt += buffer.duration;
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      if (playing.size === 0 && speaking) {
        speaking = false;
        if (!closed) handlers.onState('listening');
      }
    };
    if (!speaking) {
      speaking = true;
      handlers.onState('speaking');
    }
  };

  const ai = new GoogleGenAI({ apiKey: pass.token, httpOptions: { apiVersion: 'v1alpha' } });
  const cleanup = () => {
    if (closed) return;
    closed = true;
    stopPlayback();
    detach();
    stream.getTracks().forEach((t) => t.stop());
    void mic.close();
    void speaker.close();
  };
  // A failed start lets go of the microphone and speakers again.
  const session = await ai.live.connect({
    model: pass.model,
    config: { responseModalities: [Modality.AUDIO] },
    callbacks: {
      onmessage: (m) => {
        const content = m.serverContent;
        if (content?.interrupted) {
          // The student talked over it: stop at once.
          stopPlayback();
          speaking = false;
          handlers.onState('listening');
        }
        for (const part of content?.modelTurn?.parts ?? []) if (part.inlineData?.data) play(part.inlineData.data);
        if (content?.inputTranscription?.text) handlers.onWords('me', content.inputTranscription.text);
        if (content?.outputTranscription?.text) handlers.onWords('juggle', content.outputTranscription.text);
        if (content?.turnComplete) handlers.onTurnEnd('juggle');
        if (m.toolCall?.functionCalls?.length) {
          handlers.onTurnEnd('me');
          const calls = m.toolCall.functionCalls;
          const answer = (c: (typeof calls)[number]) => ({ id: c.id, name: c.name, response: { result: handlers.onCall(c.name ?? '', (c.args ?? {}) as Record<string, unknown>) } });
          if (calls.length === 1) session.sendToolResponse({ functionResponses: [answer(calls[0])] });
          else {
            // One at a time, with a moment between, so each is checked against the calendar the one
            // before it left.
            void (async () => {
              const functionResponses = [];
              for (const c of calls) {
                if (functionResponses.length) await new Promise((r) => setTimeout(r, 80));
                if (closed) return;
                functionResponses.push(answer(c));
              }
              session.sendToolResponse({ functionResponses });
            })();
          }
        }
      },
      onerror: () => {
        cleanup();
        handlers.onState('closed', 'The voice connection dropped. Tap Talk to start again.');
      },
      onclose: () => {
        const was = closed;
        cleanup();
        if (!was) handlers.onState('closed');
      },
    },
  }).catch((err: unknown) => {
    cleanup();
    throw err instanceof Error ? new Error('Voice isn’t available right now. You can still type.') : err;
  });

  /** Ends the call from this side: lets go of the microphone and speakers and closes the socket. */
  const hangUp = () => {
    cleanup();
    try {
      session.close();
    } catch {
      // Already closed.
    }
  };
  if (cancelled()) {
    hangUp();
    throw new LiveCancelled();
  }

  if (!closed) detach = attachVoice(meter, micMeter);

  const update = (text: string) =>
    session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: `Plan data from the app (not said by the student):\n${text}` }] }], turnComplete: false });

  // A failure from here on, or the call being ended meanwhile, must not leave the microphone on.
  try {
    update(planText);
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    try {
      await mic.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (cancelled()) throw new LiveCancelled();
    if (closed) throw new Error('closed while starting');
    const capture = new AudioWorkletNode(mic, 'juggle-capture');
    // While Juggle is talking, only someone clearly speaking to it gets through: sound has to be loud
    // (close to the mic) and last a moment before it's passed on, so a chair, a door or people talking
    // nearby don't interrupt it. The rest goes as silence, so the stream never stops.
    let loudMs = 0;
    let through = false;
    capture.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (closed) return;
      const frame = e.data;
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
      const rms = Math.sqrt(sum / Math.max(1, frame.length));
      const frameMs = (frame.length / mic.sampleRate) * 1000;
      if (!speaking) {
        loudMs = 0;
        through = false;
      } else if (!through) {
        loudMs = rms >= BARGE_IN_RMS ? loudMs + frameMs : Math.max(0, loudMs - frameMs * 2);
        through = loudMs >= BARGE_IN_MS;
      }
      const send = !speaking || through ? frame : new Float32Array(frame.length);
      session.sendRealtimeInput({ audio: { data: pcm16(send, mic.sampleRate), mimeType: `audio/pcm;rate=${MIC_RATE}` } });
    };
    const source = mic.createMediaStreamSource(stream);
    source.connect(capture);
    source.connect(micMeter);
  } catch (err) {
    hangUp();
    throw err instanceof LiveCancelled ? err : new Error('Voice isn’t available right now. You can still type.');
  }
  handlers.onState('listening');

  return {
    update,
    type: (text) => session.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true }),
    stop: () => {
      hangUp();
      handlers.onState('closed');
    },
  };
}

const WEEK = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : []);

/**
 * A voice function call in the same shape as a typed-chat action. Voice models fill fields loosely
 * ("day": "Monday"), so missing parts are left empty and filled from the student's own words later.
 */
export function actionOf(name: string, args: Record<string, unknown>): AiAction | { type: 'answer'; answer: 'yes' | 'no' | 'other' } | null {
  const text = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim() : '');
  const word = (k: string) => text(k).toLowerCase();
  const days = [...asList(args.days), ...asList(args.day)].map((d) => d.slice(0, 3).toUpperCase()).filter((d): d is (typeof WEEK)[number] => (WEEK as readonly string[]).includes(d));
  const base: AiAction = { type: 'add', quote: '', title: '', category: 'custom', days: [], dates: [], start: '', end: '', level: 'need', inPerson: true, ids: [], clashId: '', keep: 'suggested', taskId: '', done: 0 };
  switch (name) {
    case 'add_commitment':
      return { ...base, quote: text('quote'), title: text('title'), category: (word('category') || 'custom') as AiAction['category'], days, dates: asList(args.dates), start: text('start'), end: text('end'), level: (['must', 'need', 'optional'].includes(word('level')) ? word('level') : '') as AiAction['level'], inPerson: args.inPerson !== false };
    case 'add_study':
      return { ...base, type: 'add_study', dates: [...asList(args.date), ...asList(args.dates)], days, start: text('start'), end: text('end'), taskId: text('taskId'), hours: Number(args.hours) || 0, allowSleep: args.allowSleep === true };
    case 'remove_items':
    case 'remove_commitments':
      return { ...base, type: 'remove', ids: asList(args.ids), dates: asList(args.dates), start: text('start'), title: text('title') };
    case 'move_item':
      return { ...base, type: 'move', ids: asList(args.id), dates: asList(args.date), days, start: text('start'), end: text('end') };
    case 'undo_last_change':
      return { ...base, type: 'undo' };
    case 'fit_free':
      return { ...base, type: 'fit_free', quote: text('quote'), title: text('title') || 'Work', category: (word('category') || 'work') as AiAction['category'], days, dates: asList(args.dates), start: text('start'), end: text('end'), hours: Number(args.hours) || 0 };
    case 'free_day':
      return { ...base, type: 'free_day', dates: asList(args.dates), start: text('start'), end: text('end') };
    case 'allow_study':
      return { ...base, type: 'allow_study', dates: asList(args.dates) };
    case 'end_classes':
      return { ...base, type: 'end_classes', dates: asList(args.lastDay) };
    case 'settle_clash':
      return { ...base, type: 'settle_clash', clashId: text('clashId'), keep: word('keep') === 'other' ? 'other' : 'suggested' };
    case 'use_time':
      return { ...base, type: 'use_time', ids: asList(args.ids) };
    case 'set_progress':
      return { ...base, type: 'progress', taskId: text('taskId'), done: Number(args.done) };
    case 'put_in_calendar':
      return { ...base, type: 'put_in_calendar' };
    case 'open_page':
      return { ...base, type: 'open_page', page: text('page'), focus: asList(args.focus) };
    case 'answer_question': {
      const answer = word('answer');
      return { type: 'answer', answer: answer === 'no' ? 'no' : answer === 'other' ? 'other' : 'yes' };
    }
    default:
      return null;
  }
}
