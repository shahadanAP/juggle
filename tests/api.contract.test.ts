// @vitest-environment node
// Task 9 (docs/tasks/william.md): API contract tests with mocked Gemini, Stripe, Resend, Google and
// Supabase (tests/helpers/fakeServices.ts). Nothing here reaches a real service: the SDKs are
// replaced and fetch is blocked. Each endpoint's tests skip themselves until its file exists on main.
import fc from 'fast-check';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeWeeklyLoad } from '../src/logic';
import { cohortStats, planNotifications } from '../src/playbooks';
import type { ChangeEvent, ExplainRequest, ExplainResponse, Goal, PlanBlock, PlannerInput, UserState } from '../src/types';
import { fakeFetch, request, resetWorld, response, world } from './helpers/fakeServices';
import { block, local, semester } from './helpers/semester';

vi.mock('@supabase/supabase-js', async () => (await import('./helpers/fakeServices')).supabaseModule);
vi.mock('@google/genai', async (original) => ({ ...(await original<object>()), ...(await import('./helpers/fakeServices')).genaiModule }));
vi.mock('stripe', async () => {
  const { stripeModule } = await import('./helpers/fakeServices');
  return { ...stripeModule, Stripe: stripeModule.default };
});
vi.mock('resend', async () => (await import('./helpers/fakeServices')).resendModule);
vi.mock('googleapis', async () => (await import('./helpers/fakeServices')).googleapisModule);

// Every endpoint file under api/ (files and folders starting with _ are helpers, not endpoints).
const files = import.meta.glob('../api/**/*.ts');
type Handler = (req: VercelRequest, res: VercelResponse) => unknown;
const loader = (name: string) => files[`../api/${name}.ts`];
async function handlerOf(name: string): Promise<Handler> {
  return ((await loader(name)!()) as { default: Handler }).default;
}

const CRON_SECRET = 'cron-secret-for-tests';
const USER = { authorization: 'Bearer user-token-for-tests' };
const CRON = { authorization: `Bearer ${CRON_SECRET}` };

beforeEach(() => {
  resetWorld();
  world.sessions.set('user-token-for-tests', 'user-1');
  world.emails.set('user-1', 'student@example.test');
  const env: Record<string, string> = {
    SUPABASE_URL: 'https://fake.supabase.test',
    SUPABASE_SERVICE_ROLE_KEY: 'fake-service-role',
    GEMINI_API_KEY: 'fake-gemini-key',
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: 'whsec_fake',
    STRIPE_PRICE_YEARLY: 'price_yearly_fake',
    STRIPE_PRICE_MONTHLY: 'price_monthly_fake',
    RESEND_API_KEY: 're_fake',
    EMAIL_FROM: 'Juggle <juggle@example.test>',
    CRON_SECRET,
    GOOGLE_CLIENT_ID: 'fake-google-client',
    GOOGLE_CLIENT_SECRET: 'fake-google-secret',
    APP_URL: 'https://juggle.example.test',
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', fakeFetch);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function call(name: string, init: Parameters<typeof request>[0]) {
  const out = response();
  await (await handlerOf(name))(request({ query: { token: 'x'.repeat(43), id: 'cohort-1' }, ...init }), out.res);
  return out;
}

/** Calls to Stripe's API (constructing the client doesn't count). */
const stripeApiCalls = () => world.stripeCalls.filter((c) => !c.path.startsWith('new '));

// ---------------------------------------------------------------------------------------------
// Every endpoint: 405 for wrong methods, 401 without auth, 400 for bad input.
// ---------------------------------------------------------------------------------------------

type Auth = 'user' | 'cron' | 'demo' | 'public';
interface Endpoint {
  file: string;
  methods: string[]; // allowed
  auth: Auth; // demo = works signed out with demo data; public = token in the URL or OAuth redirect
  badBodies?: unknown[];
}

const NOT_OBJECTS = [[], 42, 'not json {'];
const ENDPOINTS: Endpoint[] = [
  // api/ai (Aniruddha). Demo mode (no sign-in) is allowed only for syllabus and explain.
  { file: 'ai/syllabus', methods: ['POST'], auth: 'demo', badBodies: [...NOT_OBJECTS, {}, { text: 42 }] },
  { file: 'ai/explain', methods: ['POST'], auth: 'demo', badBodies: [...NOT_OBJECTS, {}, { change: { type: 'nope' }, diff: {}, goals: [] }] },
  {
    file: 'ai/roster',
    methods: ['POST'],
    auth: 'user',
    badBodies: [...NOT_OBJECTS, {}, { imageBase64: 'AAAA', mimeType: 'image/gif', rosterName: 'Sam', weekStart: '2026-10-19' }],
  },
  { file: 'ai/posting', methods: ['POST'], auth: 'user', badBodies: [...NOT_OBJECTS, {}] },
  { file: 'ai/draft', methods: ['POST'], auth: 'user', badBodies: [...NOT_OBJECTS, {}, { kind: 'love_letter', context: {} }] },
  { file: 'ai/interview/questions', methods: ['POST'], auth: 'user', badBodies: [...NOT_OBJECTS, {}] },
  { file: 'ai/interview/score', methods: ['POST'], auth: 'user', badBodies: [...NOT_OBJECTS, {}] },
  // api/integrations (Tristan)
  { file: 'integrations/health', methods: ['GET'], auth: 'public' },
  { file: 'integrations/calendar/token', methods: ['POST'], auth: 'user' },
  { file: 'integrations/calendar/[token]', methods: ['GET'], auth: 'public' },
  { file: 'integrations/nightly', methods: ['GET'], auth: 'cron' },
  { file: 'integrations/unsubscribe', methods: ['GET', 'POST'], auth: 'public' },
  { file: 'integrations/upgrade-intent', methods: ['POST'], auth: 'user' },
  { file: 'integrations/stripe/checkout', methods: ['POST'], auth: 'user', badBodies: NOT_OBJECTS },
  { file: 'integrations/stripe/webhook', methods: ['POST'], auth: 'public' },
  { file: 'integrations/google/start', methods: ['GET'], auth: 'public' },
  { file: 'integrations/google/callback', methods: ['GET'], auth: 'public' },
  { file: 'integrations/google/sync', methods: ['POST'], auth: 'user' },
  { file: 'integrations/google/disconnect', methods: ['POST'], auth: 'user' },
  { file: 'integrations/cohort/create', methods: ['POST'], auth: 'user', badBodies: NOT_OBJECTS },
  { file: 'integrations/cohort/join', methods: ['POST'], auth: 'user', badBodies: [...NOT_OBJECTS, {}] },
  { file: 'integrations/cohort/leave', methods: ['POST'], auth: 'user', badBodies: NOT_OBJECTS },
  { file: 'integrations/cohort/[id]/stats', methods: ['GET'], auth: 'user' },
  { file: 'integrations/buddy/share', methods: ['POST'], auth: 'user', badBodies: NOT_OBJECTS },
  { file: 'integrations/buddy/[token]', methods: ['GET', 'DELETE'], auth: 'public' },
  {
    file: 'integrations/ics-import',
    methods: ['POST'],
    auth: 'user',
    // https only and no private addresses (the server must never fetch these)
    badBodies: [...NOT_OBJECTS, {}, { url: 'not a url' }, { url: 'http://example.com/cal.ics' }, { url: 'https://127.0.0.1/cal.ics' }, { url: 'https://192.168.1.10/cal.ics' }],
  },
  { file: 'integrations/mcp/token', methods: ['POST'], auth: 'user' },
];

const wrongMethods = (allowed: string[]) => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => !allowed.includes(m));
const authHeaders = (auth: Auth) => (auth === 'cron' ? CRON : USER);

describe.each(ENDPOINTS)('/api/$file', (e) => {
  describe.skipIf(!loader(e.file))('contract', () => {
    it.each(wrongMethods(e.methods))('%s → 405', async (method) => {
      const out = await call(e.file, { method, headers: authHeaders(e.auth) });
      expect(out.status).toBe(405);
    });

    if (e.auth === 'user' || e.auth === 'cron') {
      it('no Authorization header → 401', async () => {
        const out = await call(e.file, { method: e.methods[0], body: {} });
        expect(out.status).toBe(401);
      });

      it('a wrong token → 401', async () => {
        const out = await call(e.file, { method: e.methods[0], headers: { authorization: 'Bearer wrong-token' }, body: {} });
        expect(out.status).toBe(401);
      });
    }

    if (e.badBodies) {
      it.each(e.badBodies.map((body) => [JSON.stringify(body), body]))('bad input %s → 400, and nothing is called', async (_label, body) => {
        const out = await call(e.file, { method: e.methods[0], headers: { ...authHeaders(e.auth), 'content-type': 'application/json' }, body });
        expect(out.status).toBe(400);
        expect(world.geminiCalls).toHaveLength(0);
        expect(stripeApiCalls()).toHaveLength(0);
        expect(world.fetchCalls).toHaveLength(0);
      });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The template explanation never mentions grades or offers, and stays within 3 sentences.
// ---------------------------------------------------------------------------------------------

const templateFile = files['../api/ai/_lib/template.ts'];

describe.skipIf(!templateFile)('explainTemplate (AI fallback)', () => {
  let explainTemplate: (req: ExplainRequest) => ExplainResponse;
  beforeAll(async () => {
    ({ explainTemplate } = (await templateFile!()) as { explainTemplate: typeof explainTemplate });
  });

  // Titles a student might type; none of them mention grades or offers themselves.
  const title = fc.constantFrom('Career fair', 'Dentist', 'FNCE 341 midterm prep', 'Assignment 2', 'Cafe', 'Shift swap', 'Study group', 'Case report');
  // Goals that DO talk about grades and offers, which the template must not repeat.
  const goals: Goal[] = [
    { id: 'g1', type: 'academic', title: '3.7 GPA this term', target: 'GPA 3.7', priority: 1, endDate: '2026-12-18' },
    { id: 'g2', type: 'career', title: 'Get a summer analyst offer', target: '1 offer', priority: 2, endDate: '2027-01-31' },
    { id: 'g3', type: 'academic', title: 'Better grades in FNCE 341', target: 'A grade', priority: 3, endDate: '2026-12-18' },
  ];
  const at = local('2026-10-21', '18:00');
  const later = local('2026-10-21', '20:00');
  const planBlock = title.map((t): PlanBlock => ({ ...block(`b-${t}`, 'prep:x', '2026-10-21', '18:00', 2), title: t, done: false }));
  const change: fc.Arbitrary<ChangeEvent> = fc.oneof(
    title.map((t): ChangeEvent => ({ type: 'add_event', event: { id: 'e1', title: t, start: at, end: later } })),
    title.map((t): ChangeEvent => ({ type: 'add_shift', shift: { id: 's1', jobLabel: t, offCampus: true, start: at, end: later, confirmed: true } })),
    fc.constant<ChangeEvent>({ type: 'confirm_week_shifts', weekStart: '2026-10-19', shifts: [] }),
    fc.constant<ChangeEvent>({ type: 'checkin', checkin: { date: '2026-10-21', results: {} } }),
    fc.constant<ChangeEvent>({ type: 'remove_event', eventId: 'e1' }),
    title.map(
      (t): ChangeEvent => ({
        type: 'edit_deliverable',
        deliverable: { id: 'd1', courseId: 'c1', title: t, type: 'midterm', due: at, weightPct: 25, status: 'scheduled' },
      }),
    ),
  );
  const request = fc.record({
    change,
    diff: fc.record({
      moved: fc.array(title.map((t) => ({ blockId: `b-${t}`, title: t, from: { start: at, end: later }, to: { start: later, end: later } })), { maxLength: 4 }),
      added: fc.array(planBlock, { maxLength: 3 }),
      removed: fc.array(planBlock, { maxLength: 3 }),
      protectedTouched: fc.constant(false),
    }),
    goals: fc.constant(goals),
  });
  const FORBIDDEN = /\b(grades?|gpa|marks?|offers?|hired|scores?)\b/i;

  it('never mentions grades or offers, uses at most 3 sentences, and says it is the template (300 random requests)', () => {
    fc.assert(
      fc.property(request, (req) => {
        const out = explainTemplate(req);
        expect(out.source).toBe('template');
        expect(out.text).not.toMatch(FORBIDDEN);
        expect(out.text.trim().length).toBeGreaterThan(0);
        expect(out.text.split(/(?<=[.!?])\s+/).filter((s) => s.trim()).length).toBeLessThanOrEqual(3);
      }),
      { numRuns: 300 },
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Stripe: test mode only.
// ---------------------------------------------------------------------------------------------

describe.skipIf(!loader('integrations/stripe/checkout'))('Stripe checkout refuses a live key', () => {
  it('with STRIPE_SECRET_KEY = sk_live_… it fails and never calls Stripe', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fake');
    const out = await call('integrations/stripe/checkout', {
      method: 'POST',
      headers: USER,
      body: { plan: 'yearly', interval: 'yearly', price: 'yearly' },
    });
    expect(out.status).toBeGreaterThanOrEqual(400);
    expect(stripeApiCalls()).toHaveLength(0);
  });
});

describe.skipIf(!loader('integrations/stripe/webhook'))('Stripe webhook', () => {
  it('refuses a live key and never upgrades anyone', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fake');
    const out = await call('integrations/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': 't=1,v1=fake' }, body: '{}' });
    expect(out.status).toBeGreaterThanOrEqual(400);
    expect(world.tables.subscriptions ?? []).toEqual([]);
  });

  it('a bad signature is rejected and never upgrades anyone', async () => {
    const out = await call('integrations/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': 't=1,v1=fake' }, body: '{"type":"checkout.session.completed"}' });
    expect(out.status).toBe(400);
    expect(world.tables.subscriptions ?? []).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// Career centre: no numbers for groups under 10 (cohortStats, Prajnya).
// ---------------------------------------------------------------------------------------------

function cohortImplemented(): boolean {
  try {
    cohortStats('x', []);
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}
const members = (n: number, onTrack: number) =>
  Array.from({ length: n }, (_, i) => ({ onTrack: i < onTrack, crunchWeeks: i % 2 ? ['2026-10-26'] : ['2026-10-26', '2026-11-30'] }));

describe.skipIf(!cohortImplemented())('cohortStats (career-centre dashboard)', () => {
  it.each([0, 1, 9])('%i members → member count only: no on-track % and no crunch weeks', (n) => {
    expect(cohortStats('cohort-1', members(n, n))).toEqual({ cohortId: 'cohort-1', members: n, onTrackPct: null, crunchWeeks: [] });
  });

  it('10 members, 7 on track → 70 % and crunch weeks shown', () => {
    const out = cohortStats('cohort-1', members(10, 7));
    expect(out.members).toBe(10);
    expect(out.onTrackPct).toBeCloseTo(70, 6);
    expect(out.crunchWeeks.length).toBeGreaterThan(0);
    for (const w of out.crunchWeeks) expect(['2026-10-26', '2026-11-30']).toContain(w);
  });

  it('only group numbers come out (no per-student fields)', () => {
    expect(Object.keys(cohortStats('cohort-1', members(12, 9))).sort()).toEqual(['cohortId', 'crunchWeeks', 'members', 'onTrackPct']);
  });
});

// ---------------------------------------------------------------------------------------------
// Buddy link: only name, week and completion %.
// ---------------------------------------------------------------------------------------------

function userState(input: PlannerInput, blocks: PlanBlock[] = []): UserState {
  return { tier: 'free', upgradeIntentAt: null, input, schedule: { blocks, unplaced: [], options: [] }, lastRebalance: null };
}

describe.skipIf(!loader('integrations/buddy/[token]'))('GET /api/integrations/buddy/[token]', () => {
  it('shows only display name, week and completion %; no courses, shifts, applications or ids', async () => {
    const token = 'b'.repeat(43);
    const input = semester(2);
    const blocks = [block('b1', 'prep:c0-mid', '2026-11-24', '10:00', 2), { ...block('b2', 'prep:c1-mid', '2026-11-25', '10:00', 2), done: false }];
    world.tables.access_tokens = [{ token, user_id: 'user-1', kind: 'buddy', display_name: 'Priya', revoked: false, created_at: '2026-11-20T00:00:00Z' }];
    world.tables.user_state = [{ user_id: 'user-1', state: userState(input, blocks), updated_at: '2026-11-26T00:00:00Z' }];

    const out = await call('integrations/buddy/[token]', { method: 'GET', query: { token } });
    expect(out.status).toBe(200);
    const body = out.body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['completionPct', 'displayName', 'weekStart']);
    expect(body.displayName).toBe('Priya');
    expect(body.completionPct).toBeGreaterThanOrEqual(0);
    expect(body.completionPct).toBeLessThanOrEqual(100);
    for (const secret of ['TEST 101', 'Midterm', 'Cafe', 'Company 1', 'Sunday family', 'user-1', 'student@example.test']) {
      expect(out.text).not.toContain(secret);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Nightly job: emails only users who want them, always with an unsubscribe link, and running it
// twice sends nothing new (idempotent).
// ---------------------------------------------------------------------------------------------

function logicReady(): boolean {
  try {
    computeWeeklyLoad(semester(1));
    planNotifications({ input: semester(1), prevWeeks: [], weeks: [], today: '2026-10-11', sentKeys: [], lastCheckins: [] });
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}

describe.skipIf(!loader('integrations/nightly') || !logicReady())('GET /api/integrations/nightly', () => {
  function seedUsers() {
    const wants = semester(3);
    // A case report due in 2 days, so there's a deadline email to send.
    wants.courses[0].deliverables.push({
      id: 'c0-case',
      courseId: 'c0',
      title: 'Case report',
      type: 'case_report',
      due: local('2026-10-13', '23:59'),
      weightPct: 0,
      status: 'scheduled',
    });
    const optedOut = structuredClone(wants);
    optedOut.profile.notifications.email = false;
    world.emails.set('user-2', 'no-email-please@example.test');
    world.tables.user_state = [
      { user_id: 'user-1', state: userState(wants), updated_at: '2026-10-11T00:00:00Z' },
      { user_id: 'user-2', state: userState(optedOut), updated_at: '2026-10-11T00:00:00Z' },
    ];
  }

  it('without the cron secret → 401 and no emails', async () => {
    seedUsers();
    const out = await call('integrations/nightly', { method: 'GET', headers: USER });
    expect(out.status).toBe(401);
    expect(world.emailsSent).toHaveLength(0);
  });

  it('Sunday evening: emails the student who wants them (with an unsubscribe link), skips the one who opted out, and a second run sends nothing new', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(local('2026-10-11', '18:00')));
    seedUsers();

    const first = await call('integrations/nightly', { method: 'GET', headers: CRON });
    expect(first.status).toBe(200);
    const sentFirst = world.emailsSent.length;
    expect(sentFirst).toBeGreaterThan(0);
    const all = JSON.stringify(world.emailsSent);
    expect(all).toContain('student@example.test');
    expect(all).not.toContain('no-email-please@example.test');
    for (const email of world.emailsSent) expect(JSON.stringify(email).toLowerCase()).toContain('unsubscribe');

    const second = await call('integrations/nightly', { method: 'GET', headers: CRON });
    expect(second.status).toBe(200);
    expect(world.emailsSent).toHaveLength(sentFirst);
  });
});
