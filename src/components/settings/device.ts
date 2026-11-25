/**
 * What this device remembers about links and groups the student created (src/lib/localData.ts).
 * Keys holding a link secret start with `secret:` so they're never exported.
 */
import { readLocal } from '../../lib/localData';
import type { ISODateTime } from '../../types';
import { isGoogleConnected } from './googleSync';

export const KEYS = {
  feed: 'secret:calendar-feed',
  buddy: 'secret:buddy',
  /** Only whether a token exists; the token itself is never stored. */
  assistant: 'assistant:created',
  joined: 'cohorts:joined',
  created: 'cohorts:created',
} as const;

export interface FeedLink {
  url: string;
  createdAt: ISODateTime;
}
export interface BuddyLink {
  token: string;
  displayName: string;
  createdAt: ISODateTime;
}
export interface JoinedCohort {
  id: string;
  name: string | null;
}
export interface CreatedCohort {
  id: string;
  name: string;
  joinCode: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function readFeed(uid: string): FeedLink | null {
  const v = readLocal<unknown>(uid, KEYS.feed, null);
  return isObj(v) && typeof v.url === 'string' ? (v as unknown as FeedLink) : null;
}

export function readBuddy(uid: string): BuddyLink | null {
  const v = readLocal<unknown>(uid, KEYS.buddy, null);
  return isObj(v) && typeof v.token === 'string' && typeof v.displayName === 'string' ? (v as unknown as BuddyLink) : null;
}

function readList(uid: string, key: string): Record<string, unknown>[] {
  const v = readLocal<unknown>(uid, key, []);
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => isObj(x) && typeof x.id === 'string') : [];
}

export function readJoined(uid: string): JoinedCohort[] {
  return readList(uid, KEYS.joined).map((c) => ({ id: String(c.id), name: typeof c.name === 'string' ? c.name : null }));
}

export function readCreated(uid: string): CreatedCohort[] {
  return readList(uid, KEYS.created).map((c) => ({
    id: String(c.id),
    name: typeof c.name === 'string' ? c.name : 'Your group',
    joinCode: typeof c.joinCode === 'string' ? c.joinCode : '',
  }));
}

export function hasAssistantToken(uid: string): boolean {
  return readLocal<unknown>(uid, KEYS.assistant, false) === true;
}

/** Things this device knows are still on, which "Delete my data" doesn't turn off. */
export function activeConnections(uid: string): string[] {
  const out: string[] = [];
  if (readFeed(uid)) out.push('calendar feed link');
  if (isGoogleConnected(uid)) out.push('Google Calendar');
  if (readBuddy(uid)) out.push('buddy link');
  if (readJoined(uid).length > 0) out.push('career-centre group');
  if (hasAssistantToken(uid)) out.push('AI assistant token');
  return out;
}
