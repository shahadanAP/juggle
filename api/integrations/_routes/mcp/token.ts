// POST /api/integrations/mcp/token → { token, url } (FR-21): a personal token for the read-only
// AI-assistant connector. Making a new one turns the old one off.
// POST with { "revoke": true } → 204: turns the connector off (no token is left active).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { allowMethods, handleError, requireEnv, sendJson } from '../../_lib/http.js';
import { revokeTokens, rotateToken } from '../../_lib/tokens.js';

function wantsRevoke(body: unknown): boolean {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return false;
    }
  }
  return typeof value === 'object' && value !== null && (value as { revoke?: unknown }).revoke === true;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    if (wantsRevoke(req.body)) {
      await revokeTokens(userId, 'mcp');
      res.status(204).end();
      return;
    }
    const appUrl = requireEnv('APP_URL').replace(/\/+$/, '');
    const token = await rotateToken(userId, 'mcp');
    sendJson(res, 200, { token, url: `${appUrl}/api/integrations/mcp` });
  } catch (err) {
    handleError(res, err);
  }
}
