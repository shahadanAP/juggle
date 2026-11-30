// Test-only fakes: a Vercel request/response pair and a chainable Supabase client.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export function fakeReq(init: { method?: string; headers?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): VercelRequest {
  return {
    method: init.method ?? 'GET',
    headers: init.headers ?? {},
    query: init.query ?? {},
    body: init.body,
    // Raw-body readers (the Stripe webhook) iterate the request like a Node stream.
    async *[Symbol.asyncIterator]() {
      if (init.body !== undefined) yield Buffer.from(typeof init.body === 'string' ? init.body : JSON.stringify(init.body));
    },
  } as unknown as VercelRequest;
}

export interface FakeRes {
  res: VercelResponse;
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

export function fakeRes(): FakeRes {
  const out: FakeRes = { res: undefined as unknown as VercelResponse, statusCode: 200, headers: {}, body: undefined };
  const res = {
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      return res;
    },
    send(body: unknown) {
      out.body = body;
      return res;
    },
    end(body?: unknown) {
      if (body !== undefined) out.body = body;
      return res;
    },
    setHeader(name: string, value: string) {
      out.headers[name.toLowerCase()] = value;
      return res;
    },
  };
  out.res = res as unknown as VercelResponse;
  return out;
}

export interface Call {
  table: string;
  ops: { op: string; args: unknown[] }[];
}

type Result = { data: unknown; error: unknown };

/**
 * A fake Supabase client. Each `from(table)` call records its chain of operations and, when
 * awaited, resolves to the next result queued with `queue()` (default `{ data: null, error: null }`).
 */
export function fakeSupabase() {
  const calls: Call[] = [];
  const results: Result[] = [];
  /** Tables (or `rpc:<name>`) answered by a function instead of the shared queue. */
  const responders = new Map<string, (call: Call) => Result>();
  let getUserResult: { data: { user: { id: string } | null }; error: unknown } = {
    data: { user: null },
    error: { message: 'invalid' },
  };

  const answer = (call: Call): Result => responders.get(call.table)?.(call) ?? results.shift() ?? { data: null, error: null };

  const from = (table: string) => {
    const call: Call = { table, ops: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'is', 'gt', 'lte', 'in', 'order', 'range', 'limit', 'maybeSingle', 'single']) {
      builder[op] = (...args: unknown[]) => {
        call.ops.push({ op, args });
        return builder;
      };
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(answer(call)).then(resolve, reject);
    return builder;
  };

  // A SQL function call. Without a responder it answers like a function that doesn't exist yet
  // (the migration isn't applied), so tests written before it keep their queue order.
  const rpc = (name: string, args: unknown) => {
    const call: Call = { table: `rpc:${name}`, ops: [{ op: 'rpc', args: [args] }] };
    calls.push(call);
    const missing: Result = { data: null, error: { code: 'PGRST202', message: 'not found' } };
    return Promise.resolve().then(() => responders.get(call.table)?.(call) ?? missing);
  };

  const emails = new Map<string, string>();
  const client = {
    from,
    rpc,
    auth: {
      getUser: async (_jwt: string) => getUserResult,
      admin: {
        getUserById: async (id: string) =>
          emails.has(id) ? { data: { user: { id, email: emails.get(id) } }, error: null } : { data: { user: null }, error: null },
      },
    },
  } as unknown as SupabaseClient;

  return {
    client,
    calls,
    queue(...r: Result[]) {
      results.push(...r);
    },
    /** Answer every call to `table` (or `rpc:<name>`) with `fn` instead of the queue. */
    respond(table: string, fn: (call: Call) => Result) {
      responders.set(table, fn);
    },
    /** What `auth.admin.getUserById` returns for this user. */
    setEmail(id: string, email: string) {
      emails.set(id, email);
    },
    setUser(id: string | null) {
      getUserResult = id ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { message: 'invalid' } };
    },
  };
}
