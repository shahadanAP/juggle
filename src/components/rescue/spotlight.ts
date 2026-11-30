// Shows the student what Juggle is talking about: finds the words it names on the open screen, scrolls
// to them and lays a soft light over them: a slowly turning ring and a halo. In a voice call the halo
// swells with Juggle's voice (voiceLevel.ts); otherwise it breathes slowly. The page itself is never
// restyled: the light is its own layer, moved only with transform and opacity.
import { callActive, onVoiceFrame } from './voiceLevel';

/** Blocks worth lighting up whole: a row, a card, a list item. */
const BLOCK = 'li, tr, article, section, [role="listitem"], [role="row"], button, a, h1, h2, h3, dd, dt, p';
let clearTimer: ReturnType<typeof setTimeout> | undefined;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The open screen's text (not the chat), for the AI to read and explain. */
export function screenText(limit = 4000): string {
  const main = document.querySelector('main');
  return main ? (main as HTMLElement).innerText.replace(/\n{2,}/g, '\n').slice(0, limit) : '';
}

interface Light {
  target: HTMLElement;
  box: HTMLDivElement;
  halo: HTMLDivElement;
  last: string;
}
let lights: Light[] = [];
let stopFrames: (() => void) | null = null;

/** Lays the light over one element. */
function lightUp(target: HTMLElement): Light {
  const box = document.createElement('div');
  box.className = 'juggle-spot';
  if (location.pathname === '/deadlines' && target.dataset.spot?.split(/\s+/).some((key) => key.startsWith('deadline:'))) {
    box.classList.add(target.dataset.spotTone === 'exam' ? 'juggle-spot-exam' : 'juggle-spot-deadline');
  }
  // The first animation frame may be delayed (especially after navigation). Never flash the
  // fixed layer at 0,0 while waiting for follow() to measure its target.
  box.style.visibility = 'hidden';
  box.setAttribute('aria-hidden', 'true');
  const radius = Math.max(10, parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0);
  box.style.setProperty('--spot-r', `${radius}px`);
  const halo = document.createElement('div');
  halo.className = 'juggle-spot-halo';
  const tint = document.createElement('div');
  tint.className = 'juggle-spot-tint';
  const ring = document.createElement('div');
  ring.className = 'juggle-spot-ring';
  box.append(halo, tint, ring);
  document.body.append(box);
  return { target, box, halo, last: '' };
}

/** Every frame: follow each element as the page scrolls, and let the halo move with the voice. */
function follow() {
  if (stopFrames) return;
  stopFrames = onVoiceFrame((f) => {
    // A slow breath (about 4 s) when no one is speaking; the voice itself during a call.
    const breath = 0.5 + 0.5 * Math.sin((f.t * Math.PI * 2) / 4.2);
    const level = f.active ? Math.min(1, 0.22 + Math.max(f.out, f.in * 0.5) * 0.95) : 0.3 + breath * 0.35;
    for (const l of lights) {
      const r = l.target.getBoundingClientRect();
      const gone = !l.target.isConnected || (r.width === 0 && r.height === 0);
      const place = gone ? 'gone' : `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
      if (place !== l.last) {
        l.last = place;
        l.box.style.visibility = gone ? 'hidden' : 'visible';
        if (!gone) {
          l.box.style.transform = `translate(${r.left}px, ${r.top}px)`;
          l.box.style.width = `${r.width}px`;
          l.box.style.height = `${r.height}px`;
        }
      }
      l.halo.style.opacity = level.toFixed(3);
      l.halo.style.transform = `scale(${(1 + level * 0.035).toFixed(4)})`;
    }
  });
}

export function clearSpotlight() {
  clearTimeout(clearTimer);
  const leaving = lights;
  lights = [];
  stopFrames?.();
  stopFrames = null;
  for (const l of leaving) {
    l.box.classList.add('juggle-spot-out');
    setTimeout(() => l.box.remove(), 400);
  }
}

const KEY = /^(deadline|app|week|day|course|added|event|work):\S+$/;

/** Everything on screen named by a key (spotKeys.ts), like "week:2026-12-07" or "deadline:abc". */
function byKey(key: string): HTMLElement[] {
  const main = document.querySelector('main');
  if (!main) return [];
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const sel = kind === 'day' ? `[data-date="${CSS.escape(id)}"]` : `[data-spot~="${CSS.escape(key)}"]`;
  // Visible ones only (a phone shows one day of the week at a time).
  return [...main.querySelectorAll<HTMLElement>(sel)]
    .filter((el) => el.getClientRects().length > 0 && !el.closest('[data-spotlight-ignore="true"]'))
    .slice(0, kind === 'deadline' && location.pathname === '/deadlines' ? 1 : 6);
}

/** The smallest sensible block on the screen whose text holds the phrase. */
function find(phrase: string): HTMLElement | null {
  const main = document.querySelector('main');
  const want = norm(phrase);
  if (!main || want.length < 2) return null;
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT);
  let best: HTMLElement | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node as HTMLElement;
    if (!el.offsetParent && el.tagName !== 'BODY') continue; // hidden
    if (el.closest('[data-spotlight-ignore="true"]')) continue;
    const text = norm(el.innerText ?? '');
    if (!text.includes(want)) continue;
    // Ancestors include their descendants' text. Don't let a match inside ignored top chrome
    // bubble up and turn into a highlight on the whole page or its header.
    if ([...el.querySelectorAll<HTMLElement>('[data-spotlight-ignore="true"]')].some((ignored) => norm(ignored.innerText ?? '').includes(want))) continue;
    best = el; // deeper matches come later, so the last one is the tightest
  }
  if (!best) return null;
  const block = best.closest<HTMLElement>(BLOCK);
  // A block taller than most of the screen would light up everything.
  return block && main.contains(block) && block.getBoundingClientRect().height < window.innerHeight * 0.6 ? block : best;
}

/** A tab or toggle that isn't selected yet: pressing it shows what's behind it. */
const isClosedTab = (el: HTMLElement) => (el.getAttribute('aria-pressed') === 'false' || el.getAttribute('aria-selected') === 'false') && el.matches('button, [role="tab"]');

const isTab = (el: HTMLElement) => el.hasAttribute('aria-pressed') || el.getAttribute('role') === 'tab';

/**
 * Lights up the phrases on the screen. Tries for a moment, since a screen just opened may still be
 * drawing. Tabs named in the phrases are opened first. Returns the phrases it found.
 */
export async function spotlight(phrases: string[], { keepMs = 14_000, byHand = false } = {}): Promise<string[]> {
  clearSpotlight();
  // The Rescue calendar already has its own plan cues, so Juggle doesn't light it up by itself;
  // something the student clicks there still does.
  if (location.pathname === '/rescue' && !byHand) return [];
  const wanted = phrases.map((p) => p.trim()).filter(Boolean).slice(0, 12);
  if (location.pathname === '/deadlines') {
    // Only spotlight one exact deadline. Ignore broad headings, dates, and secondary phrases.
    const deadline = wanted.find((phrase) => /^deadline:\S+$/.test(phrase));
    if (!deadline) return [];
    wanted.splice(0, wanted.length, deadline);
  }
  if (!wanted.length) return [];
  const found = new Map<string, HTMLElement>();
  const keyed: HTMLElement[] = [];
  for (let tries = 0; tries < 12 && found.size < wanted.length; tries++) {
    for (const phrase of wanted) {
      if (found.has(phrase)) continue;
      if (KEY.test(phrase)) {
        let all = byKey(phrase);
        if (!all.length) continue;
        // A course key should open its card on Courses, then point at the actual detail view.
        if (phrase.startsWith('course:') && location.pathname === '/courses') {
          const card = all.find((el) => el.matches('button')) ?? all[0];
          const opener = card.matches('button') ? card : card.querySelector<HTMLElement>('button');
          if (opener) {
            opener.click();
            await new Promise((r) => setTimeout(r, 250));
            all = byKey(phrase);
          }
        }
        // A week picked on Crunch Radar opens its detail as well.
        all.filter(isClosedTab).slice(0, 1).forEach((el) => el.click());
        keyed.push(...all);
        found.set(phrase, phrase.startsWith('course:') && location.pathname === '/courses' ? all.at(-1)! : all[0]);
        continue;
      }
      const el = find(phrase);
      if (!el) continue;
      if (isClosedTab(el)) {
        el.click();
        found.set(phrase, el);
        // What the tab shows needs a moment to draw before the rest is looked for.
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      found.set(phrase, el);
    }
    if (found.size < wanted.length) await new Promise((r) => setTimeout(r, 200));
  }
  const named = [...new Set(found.values())];
  // Tabs are opened, not lit: the light goes on what they show. Named things are always lit.
  const els = [...new Set([...keyed, ...named.filter((el) => !isTab(el) && !keyed.includes(el))])];
  if (named.length && !els.length) {
    const tabs = named;
    const row = tabs.at(-1)!.closest<HTMLElement>('[role="group"], [role="tablist"]') ?? tabs.at(-1)!.parentElement;
    const panel = row?.nextElementSibling as HTMLElement | null;
    const card = (panel?.firstElementChild as HTMLElement | null) ?? panel;
    if (card) els.push(card.getBoundingClientRect().height < window.innerHeight * 0.7 ? card : panel!);
  }
  lights = els.map(lightUp);
  if (lights.length) follow();
  // Bring the first one into view, unless it already is.
  const first = els[0];
  if (first) {
    const r = first.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 120) first.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // In a call the light stays while Juggle talks it through; typed answers are read faster.
  clearTimer = setTimeout(clearSpotlight, callActive() ? keepMs * 1.5 : keepMs);
  return [...found.keys()];
}
