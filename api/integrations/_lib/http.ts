// Small HTTP helpers shared by every api/integrations endpoint.
import type { VercelRequest, VercelResponse } from '@vercel/node';

/** An error that is safe to show the caller: its message is plain and contains no secrets. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Sends 405 (with an Allow header) and returns false when the method isn't allowed. */
export function allowMethods(req: VercelRequest, res: VercelResponse, methods: string[]): boolean {
  if (req.method && methods.includes(req.method)) return true;
  res.setHeader('Allow', methods.join(', '));
  sendError(res, 405, 'Method not allowed.');
  return false;
}

export function sendJson(res: VercelResponse, status: number, body: unknown): void {
  res.status(status).json(body);
}

export function sendError(res: VercelResponse, status: number, message: string): void {
  sendJson(res, status, { error: message });
}

/**
 * Turns any thrown value into a response. Unknown errors become a generic 500 and only the
 * error's name is logged, so tokens, emails or student data in messages never reach the logs.
 */
export function handleError(res: VercelResponse, err: unknown): void {
  if (err instanceof HttpError) {
    sendError(res, err.status, err.message);
    return;
  }
  const name = err instanceof Error ? err.name : typeof err;
  console.error(`[integrations] unexpected error: ${name}`);
  sendError(res, 500, 'Something went wrong.');
}

/**
 * Parses a JSON request body (already parsed by Vercel, or a raw string) against `schema`.
 * Anything that isn't a matching JSON object → 400 with `message`.
 */
export function parseBody<T>(body: unknown, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, message: string): T {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new HttpError(400, message);
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new HttpError(400, message);
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, message);
  return parsed.data;
}

/** Reads a required env var; never echoes its value. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new HttpError(500, 'Server is missing configuration.');
  return value;
}
