// One smooth reading of how the voice call sounds, shared by everything that moves with it (the wave
// at the foot of the screen, the glow on what Juggle is talking about). Read once per frame, from
// Web Audio analysers, and smoothed the way a level meter is: quick to rise, slow to fall.

export interface VoiceFrame {
  /** A call is on. */
  active: boolean;
  /** How loud Juggle is speaking, 0..1, as the ear hears it. */
  out: number;
  /** How loud the student is speaking, 0..1. */
  in: number;
  /** Juggle's voice in four bands, low to high, 0..1: gives the wave its shape. */
  bands: [number, number, number, number];
  /** 0 = the student is the one talking, 1 = Juggle is; eased, for colour. */
  who: number;
  /** Seconds since the page loaded, for anything that drifts with time. */
  t: number;
  /** Seconds since the last frame. */
  dt: number;
}

type Listener = (f: VoiceFrame) => void;

const frame: VoiceFrame = { active: false, out: 0, in: 0, bands: [0, 0, 0, 0], who: 1, t: 0, dt: 0 };
const listeners = new Set<Listener>();
let speaker: AnalyserNode | null = null;
let mic: AnalyserNode | null = null;
let wave = new Float32Array(0);
let spectrum = new Uint8Array(0);
let raf = 0;
let last = 0;

/** Loudness in decibels mapped onto 0..1: -55 dB (near silence) to -12 dB (full speech). */
function loudness(node: AnalyserNode): number {
  if (wave.length !== node.fftSize) wave = new Float32Array(node.fftSize);
  node.getFloatTimeDomainData(wave);
  let sum = 0;
  for (const v of wave) sum += v * v;
  const db = 20 * Math.log10(Math.sqrt(sum / wave.length) + 1e-9);
  return Math.min(1, Math.max(0, (db + 55) / 43));
}

/** Moves `from` toward `to`: `rise` and `fall` are time constants in seconds. */
const ease = (from: number, to: number, dt: number, rise: number, fall: number) => from + (to - from) * (1 - Math.exp(-dt / (to > from ? rise : fall)));

function tick(now: number) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  frame.t = now / 1000;
  frame.dt = dt;
  const out = speaker ? loudness(speaker) : 0;
  const heard = mic ? loudness(mic) : 0;
  frame.out = ease(frame.out, out, dt, 0.05, 0.28);
  frame.in = ease(frame.in, heard, dt, 0.06, 0.32);
  if (speaker) {
    if (spectrum.length !== speaker.frequencyBinCount) spectrum = new Uint8Array(speaker.frequencyBinCount);
    speaker.getByteFrequencyData(spectrum);
    // Speech lives mostly below 4 kHz: four bands across it (at 24 kHz, a bin is about 47 Hz).
    const edges = [2, 8, 20, 45, 90];
    for (let b = 0; b < 4; b++) {
      let sum = 0;
      for (let i = edges[b]; i < edges[b + 1]; i++) sum += spectrum[i] ?? 0;
      const v = Math.min(1, sum / (edges[b + 1] - edges[b]) / 170);
      frame.bands[b] = ease(frame.bands[b], v, dt, 0.06, 0.35);
    }
  } else frame.bands = frame.bands.map((v) => ease(v, 0, dt, 0.1, 0.35)) as VoiceFrame['bands'];
  // Colour leans toward whoever is talking, and stays there through pauses.
  if (frame.out > 0.12 || frame.in > 0.12) frame.who = ease(frame.who, frame.out >= frame.in ? 1 : 0, dt, 0.35, 0.35);
  for (const l of listeners) l(frame);
  raf = listeners.size ? requestAnimationFrame(tick) : 0;
}

function run() {
  if (!raf && listeners.size) {
    last = 0;
    raf = requestAnimationFrame(tick);
  }
}

/** Calls `listener` every frame until the returned function is called. */
export function onVoiceFrame(listener: Listener): () => void {
  listeners.add(listener);
  run();
  return () => {
    listeners.delete(listener);
    if (!listeners.size && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}

const callListeners = new Set<(active: boolean) => void>();
/** Hears when a call starts or ends. */
export function onCallChange(listener: (active: boolean) => void): () => void {
  callListeners.add(listener);
  return () => callListeners.delete(listener);
}
export const callActive = () => frame.active;

/** A call started: these are Juggle's voice and the student's microphone. Returns the way to stop. */
export function attachVoice(out: AnalyserNode, heard: AnalyserNode): () => void {
  speaker = out;
  mic = heard;
  frame.active = true;
  callListeners.forEach((l) => l(true));
  return () => {
    if (speaker !== out) return;
    speaker = null;
    mic = null;
    frame.active = false;
    callListeners.forEach((l) => l(false));
  };
}
