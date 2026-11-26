// Small HTTP helpers shared by every api/ai endpoint.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { z } from 'zod';
import { MESSAGES } from './messages.js';

/** An error whose message is safe to show the student: plain, no secrets, no document content. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Sends 405 (with an Allow header) and returns false unless the request is a POST. */
export function allowPost(req: VercelRequest, res: VercelResponse): boolean {
  if (req.method === 'POST') return true;
  res.setHeader('Allow', 'POST');
  sendError(res, 405, MESSAGES.methodNotAllowed);
  return false;
}

export function sendJson(res: VercelResponse, status: number, body: unknown): void {
  res.status(status).json(body);
}

export function sendError(res: VercelResponse, status: number, message: string): void {
  sendJson(res, status, { error: message });
}

/**
 * Validates a JSON body against a zod schema. Vercel usually parses JSON already; a raw string is
 * parsed here. Any problem becomes a 400 with `message` (zod's own text is never shown).
 */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown, message: string): T {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new HttpError(400, message);
    }
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, message);
  return parsed.data;
}

/** Logs only the error's name, so keys, documents and answers never reach the logs. */
export function logError(scope: string, err: unknown): void {
  const name = err instanceof Error ? err.name : typeof err;
  const status = typeof (err as { status?: unknown })?.status === 'number' ? ` ${(err as { status: number }).status}` : '';
  console.error(`[ai/${scope}] ${name}${status}`);
}

/** Turns any thrown value into a response: HttpError as-is, anything else a generic 500. */
export function handleError(res: VercelResponse, scope: string, err: unknown): void {
  if (err instanceof HttpError) {
    sendError(res, err.status, err.message);
    return;
  }
  logError(scope, err);
  sendError(res, 500, MESSAGES.serverError);
}
