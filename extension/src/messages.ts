/**
 * The extension's message handling, kept apart from `chrome` so it can be tested with a fake one.
 * Juggle's page may only: say hello, get the last snapshot, and ask for a fresh read. Anything else,
 * or anything from another site, gets no answer.
 */
import type { ChromeApi, MessageSender } from './chrome';
import { D2L_HOME, D2L_HOST, JUGGLE_ORIGINS, STORED_KEYS, isReading } from './shared';

type Deps = Pick<ChromeApi, 'storage' | 'tabs'> & { version: string; now?: () => number };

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
  const stored = await deps.storage.local.get(STORED_KEYS);
  await deps.storage.local.set({ askedAt: now });
  const tabs = await deps.tabs.query({ url: `https://${D2L_HOST}/d2l/*` });
  const tab = tabs.find((t) => typeof t.id === 'number' && !/\/d2l\/(login|logout)/.test(t.url ?? ''));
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

/** Juggle's page → extension. Resolves with the reply, or undefined for "don't answer". */
export async function handleExternal(message: unknown, sender: MessageSender, deps: Deps): Promise<unknown> {
  if (!fromJuggle(sender)) return undefined;
  const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
  switch (type) {
    case 'juggle:hello':
      return { ok: true, version: deps.version };
    case 'juggle:snapshot': {
      const s = await deps.storage.local.get(STORED_KEYS);
      return { ok: true, version: deps.version, snapshot: s.snapshot ?? null, error: s.error ?? null, reading: isReading(s, deps.now?.() ?? Date.now()) };
    }
    case 'juggle:refresh':
      return { ok: true, ...(await requestRead(deps)) };
    default:
      return undefined;
  }
}

/** The popup → extension: only "read now". Messages from content scripts or web pages are ignored. */
export async function handleInternal(message: unknown, sender: MessageSender, deps: Deps & { selfId: string }): Promise<unknown> {
  if (sender.id !== deps.selfId || sender.tab) return undefined;
  const type = message && typeof message === 'object' ? (message as { type?: unknown }).type : undefined;
  if (type !== 'popup:read') return undefined;
  return { ok: true, ...(await requestRead(deps)) };
}
