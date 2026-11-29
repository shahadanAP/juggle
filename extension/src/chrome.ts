/** The few Chrome extension APIs Juggle uses, typed by hand (no @types/chrome needed). */
import type { Stored } from './shared';

export interface MessageSender {
  id?: string;
  url?: string;
  origin?: string;
  tab?: { id?: number };
}
export interface Tab {
  id?: number;
  url?: string;
}
type Listener = (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | void;

export interface ChromeApi {
  runtime: {
    id: string;
    getManifest(): { version: string };
    sendMessage(message: unknown): Promise<unknown>;
    onMessage: { addListener(fn: Listener): void };
    onMessageExternal: { addListener(fn: Listener): void };
    onInstalled: { addListener(fn: () => void): void };
  };
  storage: {
    local: {
      get(keys: readonly string[]): Promise<Stored>;
      set(items: Stored): Promise<void>;
      remove(keys: readonly string[]): Promise<void>;
    };
  };
  tabs: {
    query(info: { url?: string | string[] }): Promise<Tab[]>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
    create(props: { url: string; active?: boolean }): Promise<Tab>;
    reload(tabId: number): Promise<void>;
  };
}

export function getChrome(): ChromeApi {
  return (globalThis as unknown as { chrome: ChromeApi }).chrome;
}
