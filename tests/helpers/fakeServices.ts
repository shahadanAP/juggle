// Test-only fakes for the API contract tests: an in-memory Supabase, and stand-ins for Gemini,
// Stripe, Resend and Google. Nothing here talks to a real service. tests/api.contract.test.ts
// swaps them in with vi.mock and resets them before every test with resetWorld().
import type { VercelRequest, VercelResponse } from '@vercel/node';

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown; count?: number | null };

/** What the fakes saw. Tests read and seed this. */
export const world = {
  tables: {} as Record<string, Row[]>,
  /** Bearer token → user id, for supabase.auth.getUser. */
  sessions: new Map<string, string>(),
  /** user id → email, for supabase.auth.admin. */
  emails: new Map<string, string>(),
  geminiCalls: [] as unknown[],
  stripeKeys: [] as string[],
  stripeCalls: [] as { path: string; args: unknown[] }[],
  emailsSent: [] as unknown[],
  googleCalls: [] as { path: string; args: unknown[] }[],
  fetchCalls: [] as string[],
};

export function resetWorld(): void {
  world.tables = {};
  world.sessions = new Map();
  world.emails = new Map();
  world.geminiCalls = [];
  world.stripeKeys = [];
  world.stripeCalls = [];
  world.emailsSent = [];
  world.googleCalls = [];
  world.fetchCalls = [];
}

// ---------- In-memory Supabase ----------

/** Primary keys from supabase/schema.sql, used by upsert when no onConflict is given. */
const PRIMARY_KEYS: Record<string, string[]> = {
  user_state: ['user_id'],
  access_tokens: ['token'],
  google_tokens: ['user_id'],
  subscriptions: ['user_id'],
  notification_log: ['user_id', 'key'],
  usage_counters: ['user_id', 'period', 'kind'],
  cohorts: ['id'],
  cohort_members: ['cohort_id', 'user_id'],
  events: ['id'],
};

const table = (name: string) => (world.tables[name] ??= []);
const sameKey = (a: Row, b: Row, keys: string[]) => keys.every((k) => a[k] === b[k]);

function query(name: string) {
  type Filter = (r: Row) => boolean;
  const filters: Filter[] = [];
  let action: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  let payload: Row[] = [];
  let patch: Row = {};
  let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  let mode: 'many' | 'single' | 'maybeSingle' = 'many';
  let limit = Infinity;
  let headOnly = false;

  const run = (): Result => {
    const rows = table(name);
    let affected: Row[] = [];
    if (action === 'insert') {
      affected = payload.map((r) => ({ created_at: new Date().toISOString(), ...r }));
      rows.push(...affected);
    } else if (action === 'upsert') {
      const keys = upsertOpts.onConflict?.split(',').map((s) => s.trim()) ?? PRIMARY_KEYS[name] ?? ['id'];
      for (const r of payload) {
        const i = rows.findIndex((x) => sameKey(x, r, keys));
        if (i === -1) rows.push({ created_at: new Date().toISOString(), ...r });
        else if (!upsertOpts.ignoreDuplicates) rows[i] = { ...rows[i], ...r };
        affected.push(i === -1 ? rows[rows.length - 1] : rows[i]);
      }
    } else {
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') matched.forEach((r) => Object.assign(r, patch));
      if (action === 'delete') world.tables[name] = rows.filter((r) => !matched.includes(r));
      affected = matched;
    }
    const out = structuredClone(affected.slice(0, limit));
    if (headOnly) return { data: null, error: null, count: out.length };
    if (mode === 'single') return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'not exactly one row' } };
    if (mode === 'maybeSingle') return out.length > 1 ? { data: null, error: { message: 'many rows' } } : { data: out[0] ?? null, error: null };
    return { data: out, error: null, count: out.length };
  };

  const b: Record<string, unknown> = {
    select: (_cols?: string, opts?: { head?: boolean }) => ((headOnly = !!opts?.head), b),
    insert: (v: Row | Row[]) => ((action = 'insert'), (payload = [v].flat()), b),
    upsert: (v: Row | Row[], o?: typeof upsertOpts) => ((action = 'upsert'), (payload = [v].flat()), (upsertOpts = o ?? {}), b),
    update: (v: Row) => ((action = 'update'), (patch = v), b),
    delete: () => ((action = 'delete'), b),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), b),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    gt: (c: string, v: never) => (filters.push((r) => (r[c] as never) > v), b),
    gte: (c: string, v: never) => (filters.push((r) => (r[c] as never) >= v), b),
    lt: (c: string, v: never) => (filters.push((r) => (r[c] as never) < v), b),
    lte: (c: string, v: never) => (filters.push((r) => (r[c] as never) <= v), b),
    match: (o: Row) => (filters.push((r) => Object.entries(o).every(([k, v]) => r[k] === v)), b),
    order: () => b,
    range: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((mode = 'single'), b),
    maybeSingle: () => ((mode = 'maybeSingle'), b),
    then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
  };
  return b;
}

const fakeSupabaseClient = {
  from: (name: string) => query(name),
  rpc: async () => ({ data: null, error: null }),
  auth: {
    getUser: async (jwt?: string) => {
      const id = jwt ? world.sessions.get(jwt) : undefined;
      return id ? { data: { user: { id, email: world.emails.get(id) ?? null } }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } };
    },
    admin: {
      getUserById: async (id: string) => ({ data: { user: { id, email: world.emails.get(id) ?? null } }, error: null }),
      listUsers: async () => ({ data: { users: [...world.emails].map(([id, email]) => ({ id, email })) }, error: null }),
    },
  },
};

export const supabaseModule = { createClient: () => fakeSupabaseClient };

// ---------- A generic recorder for SDKs (Stripe, Google) ----------

/**
 * A stand-in object where any property chain can be called or constructed, e.g.
 * `stripe.checkout.sessions.create(...)`. Calls are recorded and resolve to `{ id, url, data }`.
 */
function recorder(log: { path: string; args: unknown[] }[], path = ''): unknown {
  const fn = function () {};
  return new Proxy(fn, {
    get(_t, prop) {
      if (prop === 'then') return undefined; // not a promise itself
      return recorder(log, path ? `${path}.${String(prop)}` : String(prop));
    },
    apply(_t, _this, args) {
      log.push({ path, args });
      const value = { id: 'fake_id', url: 'https://example.test/fake', data: {} };
      return Object.assign(Promise.resolve(value), value);
    },
    construct(_t, args) {
      log.push({ path: `new ${path}`, args });
      return recorder(log, path) as object;
    },
  });
}

// ---------- Gemini ----------

export const genaiModule = {
  GoogleGenAI: class {
    models = {
      generateContent: async (...args: unknown[]) => {
        world.geminiCalls.push(args);
        return { text: '' };
      },
      generateContentStream: async (...args: unknown[]) => {
        world.geminiCalls.push(args);
        return (async function* () {})();
      },
    };
  },
};

// ---------- Stripe ----------

export const stripeModule = {
  default: class {
    constructor(key: string) {
      world.stripeKeys.push(key);
      const r = recorder(world.stripeCalls) as Record<string, unknown>;
      return new Proxy(this, {
        get: (_t, prop) => {
          if (prop === 'webhooks') {
            return {
              constructEvent: () => {
                throw new Error('No signatures found matching the expected signature for payload');
              },
              constructEventAsync: async () => {
                throw new Error('No signatures found matching the expected signature for payload');
              },
            };
          }
          return r[prop as string];
        },
      });
    }
  },
};

// ---------- Resend ----------

export const resendModule = {
  Resend: class {
    emails = {
      send: async (payload: unknown) => {
        world.emailsSent.push(payload);
        return { data: { id: `email_${world.emailsSent.length}` }, error: null };
      },
    };
    batch = {
      send: async (payloads: unknown[]) => {
        world.emailsSent.push(...payloads);
        return { data: { data: payloads.map((_, i) => ({ id: `email_${i}` })) }, error: null };
      },
    };
  },
};

// ---------- Google ----------

export const googleapisModule = { google: recorder(world.googleCalls, 'google') };

// ---------- fetch (blocks the network; Resend over HTTP counts as a sent email) ----------

export async function fakeFetch(input: unknown, init?: { body?: unknown }): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  world.fetchCalls.push(url);
  if (url.startsWith('https://api.resend.com/')) {
    world.emailsSent.push(typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body);
    return new Response(JSON.stringify({ id: `email_${world.emailsSent.length}` }), { status: 200 });
  }
  return new Response('blocked in tests', { status: 503 });
}

// ---------- Vercel request / response ----------

export function request(init: { method: string; headers?: Record<string, string>; query?: Record<string, string>; body?: unknown }): VercelRequest {
  return {
    method: init.method,
    url: '/',
    headers: init.headers ?? {},
    query: init.query ?? {},
    body: init.body,
    on() {},
    // Raw-body readers (e.g. a Stripe webhook) can iterate the request like a Node stream.
    async *[Symbol.asyncIterator]() {
      if (init.body !== undefined) yield Buffer.from(typeof init.body === 'string' ? init.body : JSON.stringify(init.body));
    },
  } as unknown as VercelRequest;
}

export interface Captured {
  res: VercelResponse;
  status: number;
  headers: Record<string, string>;
  body: unknown;
  text: string;
}

/** A response that records status, headers and whatever the handler sent (json, send or write/end). */
export function response(): Captured {
  const out: Captured = { res: undefined as unknown as VercelResponse, status: 200, headers: {}, body: undefined, text: '' };
  const res = {
    statusCode: 200,
    headersSent: false,
    status(code: number) {
      out.status = code;
      res.statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      out.headers[name.toLowerCase()] = String(value);
      return res;
    },
    getHeader: (name: string) => out.headers[name.toLowerCase()],
    json(body: unknown) {
      out.body = body;
      out.text += JSON.stringify(body);
      return res;
    },
    send(body: unknown) {
      out.body = body;
      out.text += typeof body === 'string' ? body : JSON.stringify(body);
      return res;
    },
    write(chunk: unknown) {
      out.text += String(chunk);
      return true;
    },
    end(chunk?: unknown) {
      if (chunk !== undefined) out.text += String(chunk);
      return res;
    },
    redirect(a: number | string, b?: string) {
      out.status = typeof a === 'number' ? a : 302;
      out.headers.location = typeof a === 'number' ? (b ?? '') : a;
      return res;
    },
    flushHeaders() {},
    writeHead(code: number) {
      out.status = code;
      return res;
    },
  };
  // A handler that sets res.statusCode directly (instead of res.status()) is still seen.
  out.res = new Proxy(res, {
    set(t, prop, value) {
      if (prop === 'statusCode') out.status = value;
      (t as Record<string | symbol, unknown>)[prop] = value;
      return true;
    },
  }) as unknown as VercelResponse;
  return out;
}
