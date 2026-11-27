// @vitest-environment node
// Runs the real MCP endpoint on a local HTTP server and talks to it with the SDK's own client.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannerInput, UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { deadlines, thisWeek } from '../_lib/mcpData.js';
import mcp from '../_routes/mcp/index.js';
import tokenEndpoint from '../_routes/mcp/token.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

const logic = vi.hoisted(() => ({ computeWeeklyLoad: vi.fn() }));
vi.mock('../../../src/logic/index.js', () => logic);

const TOKEN = 'm'.repeat(43);
const NOW = Date.parse('2026-11-26T19:00:00Z'); // Thu Nov 26, Edmonton

const state: UserState = {
  tier: 'free',
  upgradeIntentAt: null,
  input: {
    profile: { timezone: 'America/Edmonton' },
    courses: [
      {
        id: 'c1',
        code: 'FNCE 341',
        deliverables: [
          { id: 'd1', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-12-02T18:00:00Z', weightPct: 25, status: 'scheduled' },
          { id: 'd2', courseId: 'c1', title: 'Final', type: 'final', due: '2026-12-20T18:00:00Z', weightPct: 40, status: 'scheduled' },
          { id: 'd3', courseId: 'c1', title: 'Quiz', type: 'quiz', due: '2026-11-30T18:00:00Z', weightPct: 5, status: 'done' },
        ],
      },
    ],
    applications: [
      { id: 'a1', company: 'ATB', role: 'Summer analyst', deadline: '2026-11-28T06:59:00Z', hours: 2.5, stage: 'researching' },
      { id: 'a2', company: 'RBC', role: 'Intern', deadline: '2026-11-29T06:59:00Z', hours: 2.5, stage: 'applied', submittedAt: '2026-11-20T00:00:00Z' },
    ],
    checkins: [],
    weeklyReviews: [],
  } as unknown as PlannerInput,
  schedule: {
    blocks: [
      { id: 'b2', taskId: 't', title: 'Midterm prep', kind: 'study', start: '2026-11-27T17:00:00Z', end: '2026-11-27T19:00:00Z', pinned: false, done: false },
      { id: 'b1', taskId: 't', title: 'ATB application', kind: 'application', start: '2026-11-24T17:00:00Z', end: '2026-11-24T19:00:00Z', pinned: false, done: true },
      { id: 'b0', taskId: 't', title: 'Last week', kind: 'study', start: '2026-11-18T17:00:00Z', end: '2026-11-18T18:00:00Z', pinned: false, done: true },
    ],
    unplaced: [],
    options: [],
  },
  lastRebalance: null,
};

describe('connector data', () => {
  it('get_this_week: only this week’s blocks, in time order, with local times', () => {
    const out = thisWeek(state, NOW);
    expect(out.weekStart).toBe('2026-11-23');
    expect(out.blocks.map((b) => b.title)).toEqual(['ATB application', 'Midterm prep']);
    const at = (iso: string, f: string) => DateTime.fromISO(iso, { zone: 'America/Edmonton' }).toFormat(f);
    expect(out.blocks[0].local).toBe(`${at('2026-11-24T17:00:00Z', 'ccc d LLL, h:mm a')} – ${at('2026-11-24T19:00:00Z', 'h:mm a')}`);
  });

  it('get_deadlines: next 14 days, skipping done and submitted items', () => {
    const out = deadlines(state, NOW);
    expect(out.items.map((i) => i.title)).toEqual(['ATB: Summer analyst', 'FNCE 341 Midterm']);
  });
});

// ---------- the real endpoint over HTTP ----------

let server: Server;
let url: URL;
let db: ReturnType<typeof fakeSupabase>;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    // Vercel parses JSON bodies before the handler runs; do the same here.
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString();
    (req as unknown as { body: unknown }).body = raw ? JSON.parse(raw) : undefined;
    (req as unknown as { query: unknown }).query = {};
    const vres = Object.assign(res, {
      status(code: number) {
        res.statusCode = code;
        return vres;
      },
      json(body: unknown) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(body));
        return vres;
      },
    });
    await mcp(req as unknown as VercelRequest, vres as unknown as VercelResponse);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/integrations/mcp`);
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  logic.computeWeeklyLoad.mockReturnValue([
    { weekStart: '2026-11-16', weekNumber: 11, capacityH: 30, demandH: 20, load: 0.67, status: 'green', confidence: 'confirmed', sameDayFlags: [], offCampusH: 15, overWorkCap: false, topItems: [] },
    { weekStart: '2026-11-30', weekNumber: 13, capacityH: 30, demandH: 36, load: 1.2, status: 'red', confidence: 'estimated', sameDayFlags: ['2026-12-02'], offCampusH: 15, overWorkCap: false, topItems: ['FNCE 341 Midterm'] },
  ]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __setDbForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Every token lookup finds an active mcp token for user-1; every state read finds `state`. */
function signedIn() {
  const tokenRow = { data: { user_id: 'user-1', kind: 'mcp', revoked: false }, error: null };
  const stateRow = { data: { state }, error: null };
  db.queue(tokenRow, tokenRow, tokenRow, stateRow, tokenRow, stateRow, tokenRow, stateRow, tokenRow, stateRow, tokenRow, stateRow);
}

async function connect(token = TOKEN) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}

describe('POST /api/integrations/mcp', () => {
  it('lists exactly the three read-only tools', async () => {
    signedIn();
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['get_crunch_radar', 'get_deadlines', 'get_this_week']);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(true);
    await client.close();
  });

  it('get_crunch_radar returns this week onwards', async () => {
    signedIn();
    const client = await connect();
    const res = await client.callTool({ name: 'get_crunch_radar', arguments: {} });
    const data = JSON.parse((res.content as { text: string }[])[0].text);
    expect(data.weeks).toEqual([expect.objectContaining({ weekStart: '2026-11-30', status: 'red', loadPct: 120, topItems: ['FNCE 341 Midterm'] })]);
    await client.close();
  });

  it('get_deadlines and get_this_week answer from the saved plan', async () => {
    signedIn();
    const client = await connect();
    const d = JSON.parse(((await client.callTool({ name: 'get_deadlines', arguments: {} })).content as { text: string }[])[0].text);
    expect(d.items).toHaveLength(2);
    const w = JSON.parse(((await client.callTool({ name: 'get_this_week', arguments: {} })).content as { text: string }[])[0].text);
    expect(w.blocks).toHaveLength(2);
    await client.close();
  });

  it('there is no write tool to call', async () => {
    signedIn();
    const client = await connect();
    const res = await client.callTool({ name: 'add_event', arguments: {} }).catch((e: unknown) => ({ isError: true, e }));
    expect(res.isError).toBe(true);
    await client.close();
  });

  it('no token, a malformed one or a revoked one → 401', async () => {
    const post = async (headers: Record<string, string>) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
    expect((await post({})).status).toBe(401);
    expect((await post({ authorization: 'Bearer short' })).status).toBe(401);
    db.queue({ data: { user_id: 'user-1', kind: 'mcp', revoked: true }, error: null });
    const revoked = await post({ authorization: `Bearer ${TOKEN}` });
    expect(revoked.status).toBe(401);
    expect(revoked.headers.get('www-authenticate')).toContain('Bearer');
  });

  it('GET and DELETE → 405 (stateless: no stream, no session)', async () => {
    for (const method of ['GET', 'DELETE']) expect((await fetch(url, { method })).status).toBe(405);
  });
});

describe('POST /api/integrations/mcp/token', () => {
  beforeEach(() => vi.stubEnv('APP_URL', 'https://juggle.test'));
  afterEach(() => vi.unstubAllEnvs());

  it('rotates the token and returns the connector URL', async () => {
    db.setUser('user-1');
    const out = fakeRes();
    await tokenEndpoint(fakeReq({ method: 'POST', headers: { authorization: 'Bearer jwt' }, body: {} }), out.res);
    expect(out.statusCode).toBe(200);
    const body = out.body as { token: string; url: string };
    expect(body.url).toBe('https://juggle.test/api/integrations/mcp');
    expect(db.calls[0].ops).toContainEqual({ op: 'eq', args: ['kind', 'mcp'] });
    expect(db.calls[1].ops[0].args[0]).toMatchObject({ token: body.token, user_id: 'user-1', kind: 'mcp' });
  });

  it('{ revoke: true } turns the connector off → 204, no new token', async () => {
    db.setUser('user-1');
    const out = fakeRes();
    await tokenEndpoint(fakeReq({ method: 'POST', headers: { authorization: 'Bearer jwt' }, body: { revoke: true } }), out.res);
    expect(out.statusCode).toBe(204);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].ops[0]).toEqual({ op: 'update', args: [{ revoked: true }] });
  });

  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await tokenEndpoint(fakeReq({ method: 'POST' }), out.res);
    expect(out.statusCode).toBe(401);
  });
});
