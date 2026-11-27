// /api/integrations/mcp: a READ-ONLY MCP server (FR-21) over the Streamable HTTP transport, so a
// student can ask their own AI assistant about their plan. Auth: `Authorization: Bearer <mcp token>`
// (from POST /api/integrations/mcp/token). Stateless (one server per request, JSON responses, no
// sessions), which suits serverless. Tools: get_crunch_radar, get_this_week, get_deadlines.
// There are no write tools: nothing here can change the plan.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { UserState } from '../../../../src/types/index.js';
import { bearer } from '../../_lib/auth.js';
import { getUserState } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError } from '../../_lib/http.js';
import { crunchRadar, deadlines, thisWeek } from '../../_lib/mcpData.js';
import { verifyToken } from '../../_lib/tokens.js';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function result(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

/** Builds the server for one student. Each tool re-reads the saved state, so answers are current. */
export function buildServer(load: () => Promise<UserState | null>, now: () => number = Date.now): McpServer {
  const server = new McpServer({ name: 'juggle', version: '1.0.0' }, { capabilities: { tools: {} } });
  const withState = async <T>(fn: (s: UserState, nowMs: number) => T) => {
    const state = await load();
    if (!state?.input) return { ...result({ error: 'No saved plan yet. Set up Juggle first.' }), isError: true };
    try {
      return result(fn(state, now()));
    } catch (err) {
      console.error(`[integrations] mcp tool failed: ${err instanceof Error ? err.name : typeof err}`);
      return { ...result({ error: 'Juggle could not read this part of the plan right now.' }), isError: true };
    }
  };

  server.registerTool(
    'get_crunch_radar',
    {
      title: 'Crunch Radar',
      description:
        "The student's workload forecast for this week and the rest of term: load % (demand ÷ free hours), status (green ≤ 85%, amber ≤ 100%, red = crunch week), top items, and days with 2+ graded items due. 'estimated' weeks use the usual shift pattern.",
      annotations: READ_ONLY,
    },
    () => withState(crunchRadar),
  );
  server.registerTool(
    'get_this_week',
    {
      title: "This week's plan",
      description: "The study and application blocks Juggle planned for the student's current week (Mon–Sun, their time zone), plus any hours that could not be placed.",
      annotations: READ_ONLY,
    },
    () => withState(thisWeek),
  );
  server.registerTool(
    'get_deadlines',
    {
      title: 'Upcoming deadlines',
      description: 'Graded course items and internship applications due in the next 14 days that are not done or submitted yet.',
      annotations: READ_ONLY,
    },
    () => withState((s, n) => deadlines(s, n)),
  );
  return server;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Stateless server: no SSE stream to open (GET) and no session to end (DELETE).
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await verifyToken(bearer(req), 'mcp');
    if (!userId) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="juggle"');
      throw new HttpError(401, 'Create a personal connector token in Juggle (Settings → AI assistant) and send it as a Bearer token.');
    }

    const server = buildServer(() => getUserState(userId));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (res.headersSent) return;
    handleError(res, err);
  }
}
