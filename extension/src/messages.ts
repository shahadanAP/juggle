/**
 * The extension's message handling, kept apart from `chrome` so it can be tested with a fake one.
 * Juggle's page may only: say hello, get the last snapshot, ask for a fresh read, turn reading
 * marks on or off, and get one course PDF by its numeric IDs. Anything else, or anything from another site, gets no answer.
 */
import type { ChromeApi, MessageSender } from './chrome';
import { D2L_HOME, D2L_HOST, JUGGLE_ORIGINS, STORED_KEYS, isReading, withoutMarks } from './shared';

type Deps = Pick<ChromeApi, 'storage' | 'tabs'> & { version: string; now?: () => number; sleep?: (ms: number) => Promise<void> };

/** How long a D2L tab Juggle opened gets to load before a file request gives up. */
const TAB_READY_MS = 20_000;
const TAB_POLL_MS = 1000;
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
/** A D2L tab that's signed in (not the login or logout page). */
const usableTab = (t: { id?: number; url?: string }) => typeof t.id === 'number' && !/\/d2l\/(login|logout)/.test(t.url ?? '');

function originOf(sender: MessageSender): string | null {
  if (sender.origin) return sender.origin;
  try {
    return sender.url ? new URL(sender.url).origin : null;
  } catch {
    return null;
  }
}

export function fromJuggle(sender: MessageSender): boolean {
  const origin = originOf(sender);
  return !!origin && JUGGLE_ORIGINS.includes(origin);
}

/**
 * Starts a read: tells an open D2L tab to read now, or opens D2L (in front the first time, when the
 * student may still need to sign in; behind Juggle after that). Returns whether a tab was opened.
 */
export async function requestRead(deps: Deps): Promise<{ opened: boolean }> {
  const now = deps.now?.() ?? Date.now();
  // The saved state and the open D2L tabs don't depend on each other: look both up at once.
  const [stored, tabs] = await Promise.all([deps.storage.local.get(STORED_KEYS), deps.tabs.query({ url: `https://${D2L_HOST}/d2l/*` })]);
  await deps.storage.local.set({ askedAt: now });
  const tab = tabs.find(usableTab);
  if (tab?.id !== undefined) {
    try {
      await deps.tabs.sendMessage(tab.id, { type: 'juggle:read-now' });
    } catch {
      // The tab was open before the extension was installed, so it has no content script yet.
      await deps.tabs.reload(tab.id);
    }
    return { opened: false };
  }
  await deps.tabs.create({ url: D2L_HOME, active: !stored.snapshot });
  return { opened: true };
}

/**
 * Downloads one course PDF through a D2L tab (its content script fetches it, as the student), opening
 * D2L behind Juggle when no tab is open. Only numeric IDs come in; the D2L path is built in the tab.
 */
export async function fetchFile(orgUnitId: number, topicId: number, deps: Deps): Promise<unknown> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ask = { type: 'juggle:get-file', orgUnitId, topicId };
  const tabs = await deps.tabs.query({ url: `https://${D2L_HOST}/d2l/*` });
  let tabId = tabs.find(usableTab)?.id;
  let opened = false;
  if (tabId === undefined) {
    tabId = (await deps.tabs.create({ url: D2L_HOME, active: false })).id;
    opened = true;
  }
  if (tabId === undefined) return { ok: false, error: 'no-tab' };
  for (let waited = 0; waited <= TAB_READY_MS; waited += TAB_POLL_MS) {
    try {
      const reply = await deps.tabs.sendMessage(tabId, ask);
      if (reply) return reply;
    } catch {
      // A tab that was open before the extension was installed or reloaded has no live content
      // script: reload it once. A tab Juggle just opened is still loading: keep waiting.
      if (!opened) {
        opened = true;
        await deps.tabs.reload(tabId);
      }
    }
    await sleep(TAB_POLL_MS);
  }
  return { ok: false, error: 'no-tab' };
}

/** Remembers whether to read marks. Turning it off also forgets the marks already read. */
export async function setMarks(on: boolean, deps: Deps): Promise<void> {
  const { snapshot } = await deps.storage.local.get(STORED_KEYS);
  await deps.storage.local.set({ marks: on, ...(!on && snapshot ? { snapshot: withoutMarks(snapshot) } : {}) });
}

/** Juggle's page → extension. Resolves with the reply, or undefined for "don't answer". */
export async function handleExternal(message: unknown, sender: MessageSender, deps: Deps): Promise<unknown> {
  if (!fromJuggle(sender)) return undefined;
  const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
  switch (type) {
    case 'juggle:hello':
      return { ok: true, version: deps.version };
    case 'juggle:snapshot': {
      const s = await deps.storage.local.get(STORED_KEYS);
      return {
        ok: true,
        version: deps.version,
        snapshot: s.snapshot ?? null,
        error: s.error ?? null,
        reading: isReading(s, deps.now?.() ?? Date.now()),
        triedAt: s.triedAt ?? null,
        marks: !!s.marks,
      };
    }
    case 'juggle:refresh':
      return { ok: true, ...(await requestRead(deps)) };
    case 'juggle:marks': {
      const { on } = message as { on?: unknown };
      if (typeof on !== 'boolean') return { ok: false, error: 'bad-request' };
      await setMarks(on, deps);
      return { ok: true, marks: on };
    }
    case 'juggle:file': {
      const { orgUnitId, topicId } = message as { orgUnitId?: unknown; topicId?: unknown };
      if (!isId(orgUnitId) || !isId(topicId)) return { ok: false, error: 'bad-request' };
      return fetchFile(orgUnitId, topicId, deps);
    }
    default:
      return undefined;
  }
}

/** The popup → extension: "read now", and marks on or off. Messages from content scripts or web pages are ignored. */
export async function handleInternal(message: unknown, sender: MessageSender, deps: Deps & { selfId: string }): Promise<unknown> {
  if (sender.id !== deps.selfId || sender.tab) return undefined;
  const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
  if (type === 'popup:marks') {
    const { on } = message as { on?: unknown };
    if (typeof on !== 'boolean') return { ok: false, error: 'bad-request' };
    await setMarks(on, deps);
    return { ok: true, ...(on ? await requestRead(deps) : {}) };
  }
  if (type !== 'popup:read') return undefined;
  return { ok: true, ...(await requestRead(deps)) };
}
