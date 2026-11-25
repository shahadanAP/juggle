// Random, url-safe access tokens for the .ics feed, buddy links and the MCP connector.
import { randomBytes } from 'node:crypto';
import { getDb, type AccessTokenRow, type TokenKind } from './db.js';
import { HttpError } from './http.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** 32 random bytes as base64url (43 characters, no padding). */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function isWellFormedToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

export async function createToken(userId: string, kind: TokenKind, displayName?: string): Promise<string> {
  const token = newToken();
  const { error } = await getDb()
    .from('access_tokens')
    .insert({ token, user_id: userId, kind, display_name: displayName ?? null });
  if (error) throw new HttpError(500, 'Database error.');
  return token;
}

/** Returns the owner's userId, or null if the token is malformed, unknown, the wrong kind or revoked. */
export async function verifyToken(token: unknown, kind: TokenKind): Promise<string | null> {
  if (!isWellFormedToken(token)) return null;
  const { data, error } = await getDb()
    .from('access_tokens')
    .select('user_id, kind, revoked')
    .eq('token', token)
    .maybeSingle();
  if (error) throw new HttpError(500, 'Database error.');
  const row = data as Pick<AccessTokenRow, 'user_id' | 'kind' | 'revoked'> | null;
  if (!row || row.kind !== kind || row.revoked) return null;
  return row.user_id;
}

/** Revokes every active token of this kind for the user. */
export async function revokeTokens(userId: string, kind: TokenKind): Promise<void> {
  const { error } = await getDb()
    .from('access_tokens')
    .update({ revoked: true })
    .eq('user_id', userId)
    .eq('kind', kind)
    .eq('revoked', false);
  if (error) throw new HttpError(500, 'Database error.');
}

/** Revokes the user's old tokens of this kind and returns a fresh one. */
export async function rotateToken(userId: string, kind: TokenKind, displayName?: string): Promise<string> {
  await revokeTokens(userId, kind);
  return createToken(userId, kind, displayName);
}
